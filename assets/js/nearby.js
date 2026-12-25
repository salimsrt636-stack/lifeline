// Cleaned nearby facilities script
const status = document.getElementById("facilityStatus");
const results = document.getElementById("facilityResults");
const button = document.getElementById("findNearby");
const menuToggle = document.getElementById("nearbyMenuToggle");
const navigation = document.getElementById("nearbyNav");
const radiusKm = 15;
const config = window.LIFELINE_SUPABASE_CONFIG;
if (config?.url && config.anonKey && window.supabase) {
  window.LifelineUI?.connect(window.supabase.createClient(config.url, config.anonKey));
}

const escapeHTML = (value) => String(value ?? "").replace(/[&<>\"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
})[char]);

menuToggle.addEventListener("click", () => {
  const isOpen = navigation.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});
navigation.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  navigation.classList.remove("open");
  menuToggle.setAttribute("aria-expanded", "false");
}));

function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = v => v * Math.PI / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function facilityType(tags) {
  if (tags.healthcare === "blood_bank" || tags.amenity === "blood_bank")
    return "Blood bank";
  if (tags.amenity === "hospital" || tags.healthcare === "hospital")
    return "Hospital";
  return "";
}

function getCoordinates(el) {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  return { lat: Number(lat), lon: Number(lon) };
}

function prepareFacilities(elements, anchorLat, anchorLon) {
  const places = elements.map(el => {
    const tags = el.tags || {};
    const {lat, lon} = getCoordinates(el);
    return {
      name: tags.name || tags["name:en"] || "Unnamed medical facility",
      type: facilityType(tags),
      address: [tags["addr:street"], tags["addr:suburb"], tags["addr:city"]].filter(Boolean).join(", "),
      lat,
      lon,
      distance: Number.isFinite(anchorLat) && Number.isFinite(anchorLon) ? distanceKm(anchorLat, anchorLon, lat, lon) : Number.POSITIVE_INFINITY
    };
  }).filter(p => p.type && Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.distance <= radiusKm);

  const unique = [...new Map(places.map(p => [`${p.type}|${p.name}|${p.lat.toFixed(5)}|${p.lon.toFixed(5)}`, p])).values()];
  return unique.sort((a, b) => a.distance - b.distance);
}

function renderFacilityCards(places) {
  if (!places.length) return `<div class="facility-empty">No facilities of this type were found within 15 km.</div>`;
  return places.map(place => {
    const distance = ` · ${place.distance.toFixed(1)} km away`;
    const icon = place.type === "Hospital" ? "🏥" : "🩸";
    return `<article class="facility-card">
      <div class="facility-image-wrap" aria-hidden="true">${icon}</div>
      <p class="muted">${escapeHTML(place.type)}${distance}</p>
      <h3>${escapeHTML(place.name)}</h3>
      <p>${escapeHTML(place.address || "Address not listed on OpenStreetMap")}</p>
    </article>`;
  }).join("");
}

function renderFacilities(places) {
  const bloodBanks = places.filter(p => p.type === "Blood bank");
  const hospitals = places.filter(p => p.type === "Hospital");
  status.textContent = `Found ${bloodBanks.length} blood banks and ${hospitals.length} hospitals within 15 km, sorted by distance.`;
  results.innerHTML = `
    <section class="facility-group" aria-labelledby="bloodBankResultsTitle">
      <div class="facility-group-heading"><h2 id="bloodBankResultsTitle">Blood banks within 15 km</h2><span>${bloodBanks.length}</span></div>
      <div class="facility-category-cards">${renderFacilityCards(bloodBanks)}</div>
    </section>
    <section class="facility-group" aria-labelledby="hospitalResultsTitle">
      <div class="facility-group-heading"><h2 id="hospitalResultsTitle">Hospitals within 15 km</h2><span>${hospitals.length}</span></div>
      <div class="facility-category-cards">${renderFacilityCards(hospitals)}</div>
    </section>`;
}

async function fetchFromOpenStreetMap(lat, lon) {
  const overpassQuery = `[out:json][timeout:20];(
    nwr["amenity"~"^(hospital|blood_bank)$"](around:${radiusKm * 1000},${lat},${lon});
    nwr["healthcare"~"^(hospital|blood_bank)$"](around:${radiusKm * 1000},${lat},${lon});
  );out center tags;`;
  for (const endpoint of [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter"
  ]) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data.elements) && !data.remark) return data;
    } catch {
      // Try the next provider.
    }
  }
  throw new Error("OpenStreetMap search is unavailable.");
}

async function fetchFacilities(search) {
  if (!config?.url || !config?.anonKey) {
    throw new Error("Supabase is not configured. Add the project URL and publishable key to supabase-config.js.");
  }
  const response = await fetch(`${config.url.replace(/\/$/, "")}/functions/v1/nearby-facilities`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": config.anonKey
    },
    body: JSON.stringify(search),
    signal: AbortSignal.timeout(35000)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Facility search returned HTTP ${response.status}.`);
  if (!Array.isArray(data.elements)) throw new Error("Facility search returned an invalid response.");
  return data;
}

button.addEventListener("click", () => {
  if (location.protocol === "file:") {
    status.textContent = "Chrome blocks location on file pages. Open Lifeline with VS Code Live Server or HTTPS, then allow location access.";
    return;
  }
  if (!navigator.geolocation) {
    status.textContent = "This browser does not support location access. Nearby facilities cannot be searched.";
    return;
  }
  button.disabled = true;
  status.textContent = "Getting your location…";
  results.replaceChildren();
  navigator.geolocation.getCurrentPosition(async pos => {
    const { latitude, longitude } = pos.coords;
    status.textContent = "Finding hospitals and blood banks within 15 km…";
    try {
      let data;
      try {
        data = await fetchFacilities({ latitude, longitude });
      } catch (apiErr) {
        console.warn("Function call failed, trying OSM fallback:", apiErr);
        try {
          data = await fetchFromOpenStreetMap(latitude, longitude);
        } catch {
          throw apiErr;
        }
      }
      const places = prepareFacilities(data.elements, latitude, longitude);
      renderFacilities(places);
    } catch (err) {
      console.error("Could not search nearby facilities:", err);
      const msg = err instanceof TypeError && err.message === "Failed to fetch"
        ? "The nearby-facilities Supabase function could not be reached. Deploy it with supabase functions deploy nearby-facilities and check your connection."
        : err instanceof Error ? err.message : "An unexpected error occurred.";
      status.textContent = `Could not load nearby facility data: ${msg}`;
      results.innerHTML = `<div class="facility-card"><p>Check your connection and select Find near me again.</p></div>`;
    } finally {
      button.disabled = false;
    }
  }, err => {
    status.textContent = err.code === 1
      ? "Location is blocked in Chrome. Open site settings beside the address bar, set Location to Allow, then select Find near me again."
      : err.code === 3
        ? "Location request timed out. Try again to search in Lifeline."
        : "Your location is unavailable. Try again to search in Lifeline.";
    results.innerHTML = `<div class="facility-card"><p>Nearby facilities stay inside Lifeline. Allow location access and try again.</p></div>`;
    button.disabled = false;
  }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 });
});
