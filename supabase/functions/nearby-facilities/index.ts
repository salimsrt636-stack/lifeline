const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const endpoints = [
  "https://maps.vk.com/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];
const radiusMeters = 15000;
type OverpassElement = {
  tags?: Record<string, string>;
};

function isFacility(value: unknown): value is OverpassElement {
  if (!value || typeof value !== "object") return false;
  const tags = (value as OverpassElement).tags;
  if (!tags) return false;
  return ["hospital", "blood_bank"].includes(tags.amenity) ||
    ["hospital", "blood_bank"].includes(tags.healthcare);
}

const userAgent = "LifelineApp/1.1 (+https://salimsrt636-stack.github.io/lifeline/)";

async function fetchFromOverpass(query: string): Promise<unknown[]> {
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint + "?data=" + encodeURIComponent(query), {
        headers: { "User-Agent": userAgent },
        signal: AbortSignal.timeout(endpoint.includes("maps.vk.com") ? 15000 : 8000)
      });
      if (!response.ok) {
        console.warn("Provider returned", response.status);
        await response.body?.cancel();
        continue;
      }
      const data = await response.json();
      if (!Array.isArray(data?.elements)) throw new Error("Overpass returned an invalid response.");
      if (data.remark) throw new Error("Overpass returned incomplete results.");
      return data.elements.filter(isFacility);
    } catch {
      console.error(`Nearby facility provider failed (${endpoint}).`);
    }
  }
  throw new Error("No facility providers available.");
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405, headers: corsHeaders });
  }

  let payload: Record<string, unknown>;
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body.");
    payload = body as Record<string, unknown>;
  } catch {
    return Response.json({ error: "A valid search request is required." }, { status: 400, headers: corsHeaders });
  }

  if (payload.mode === "city") {
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    if (name.length < 2 || name.length > 100) {
      return Response.json({error: "Invalid city."}, {status: 400, headers: corsHeaders});
    }
    try {
      const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
      url.search = new URLSearchParams({name, count:"6", language:"en"}).toString();
      const response = await fetch(url, {signal: AbortSignal.timeout(5000)});
      if (!response.ok) throw new Error();
      const data = await response.json();
      return Response.json({results: data.results || []}, {headers: corsHeaders});
    } catch {
      return Response.json({error: "City lookup unavailable."}, {status: 502, headers: corsHeaders});
    }
  }
  const latitude = payload.latitude;
  const longitude = payload.longitude;
  if ((payload.mode !== undefined && payload.mode !== "nearby") ||
      typeof latitude !== "number" || !Number.isFinite(latitude) ||
      latitude < -90 || latitude > 90 ||
      typeof longitude !== "number" || !Number.isFinite(longitude) ||
      longitude < -180 || longitude > 180) {
    return Response.json(
      { error: "A valid latitude and longitude are required for a 15 km nearby search." },
      { status: 400, headers: corsHeaders }
    );
  }
  // Fetch a small bounding box. The client checks exact distances to each centre.
  const dy = radiusMeters / 110000;
  const dx = dy / Math.cos(Math.min(90, Math.abs(latitude) + dy) * Math.PI / 180);
  const bounds = Math.abs(longitude) + dx >= 180
    ? `around:${radiusMeters + 8000},${latitude.toFixed(1)},${longitude.toFixed(1)}`
    : [latitude - dy, longitude - dx, latitude + dy, longitude + dx]
        .map((n, i) => (i < 2 ? Math.floor(n * 10) : Math.ceil(n * 10)) / 10).join(",");
  const query = `[out:json][timeout:13];(
    nwr["amenity"="hospital"](${bounds});
    nwr["amenity"="blood_bank"](${bounds});
    nwr["healthcare"="hospital"](${bounds});
    nwr["healthcare"="blood_bank"](${bounds});
  );out center tags qt;`;

  try {
    const elements = await fetchFromOverpass(query);
    return Response.json({ elements }, {
      headers: { ...corsHeaders, "Cache-Control": "no-store" }
    });
  } catch {
    return Response.json(
      { error: "Nearby facility providers could not be reached." },
      { status: 502, headers: corsHeaders }
    );
  }
});
