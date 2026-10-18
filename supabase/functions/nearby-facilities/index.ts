const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const endpoints = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter"
];
const radiusMeters = 15000;

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405, headers: corsHeaders });
  }

  let latitude: unknown;
  let longitude: unknown;
  try {
    const body = await request.json();
    latitude = body?.latitude;
    longitude = body?.longitude;
  } catch {
    return Response.json({ error: "A valid latitude and longitude are required." }, { status: 400, headers: corsHeaders });
  }

  if (
    typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
  ) {
    return Response.json({ error: "Latitude or longitude is outside the valid range." }, { status: 400, headers: corsHeaders });
  }

  const query = `[out:json][timeout:25];(
    node["amenity"~"^(hospital|clinic|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
    way["amenity"~"^(hospital|clinic|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
    relation["amenity"~"^(hospital|clinic|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
    node["healthcare"~"^(hospital|clinic|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
    way["healthcare"~"^(hospital|clinic|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
    relation["healthcare"~"^(hospital|clinic|blood_bank)$"](around:${radiusMeters},${latitude},${longitude});
  );out center tags;`;

  let lastError: unknown;
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(30000)
      });
      if (!response.ok) throw new Error(`Overpass returned HTTP ${response.status}.`);
      const data = await response.json();
      if (!Array.isArray(data?.elements)) throw new Error("Overpass returned an invalid response.");
      return Response.json({ elements: data.elements }, {
        headers: { ...corsHeaders, "Cache-Control": "public, max-age=60" }
      });
    } catch (error) {
      lastError = error;
      console.error(`Nearby facility provider failed (${endpoint}).`, error);
    }
  }

  return Response.json(
    { error: lastError instanceof Error ? lastError.message : "Nearby facility providers could not be reached." },
    { status: 502, headers: corsHeaders }
  );
});
