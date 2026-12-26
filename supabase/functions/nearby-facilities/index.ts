const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const endpoints = [
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass-api.de/api/interpreter"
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

const userAgent = "LifelineApp/1.0";

async function fetchFromOverpass(query: string): Promise<unknown[]> {
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": userAgent
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error(`Overpass returned HTTP ${response.status}.`);
      const data = await response.json();
      if (!Array.isArray(data?.elements)) throw new Error("Overpass returned an invalid response.");
      if (data.remark) throw new Error("Overpass returned incomplete results.");
      return data.elements.filter(isFacility);
    } catch (error) {
      console.error(`Nearby facility provider failed (${endpoint}).`, error);
    }
  }
  throw new Error("Overpass endpoints could not be reached.");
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
  const query = `[out:json][timeout:12];(
    nwr["amenity"~"^(hospital|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
    nwr["healthcare"~"^(hospital|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
  );out center tags;`;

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
