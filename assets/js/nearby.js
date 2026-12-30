// Nearby facilities
const facilityStatus = document.getElementById("facilityStatus");
const results = document.getElementById("facilityResults");
const button = document.getElementById("findNearby");
const menuToggle = document.getElementById("nearbyMenuToggle");
const navigation = document.getElementById("nearbyNav");
const radiusKm = 15;
const config = window.LIFELINE_SUPABASE_CONFIG;
function connectAccount() {
  try {
    if (config?.url && config.anonKey && window.supabase) {
      window.LifelineUI?.connect(window.supabase.createClient(config.url, config.anonKey));
    }
  } catch { console.warn("Account controls unavailable."); }
}
if (window.supabase) connectAccount();
else document.getElementById("nearbyAuth").addEventListener("load", connectAccount);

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

function facilityPhone(tags) {
  for (const field of ["contact:phone", "phone", "contact:mobile", "mobile"]) {
    for (const entry of String(tags[field] || "").split(/[;,/]/)) {
      const number = entry.replace(/[\s().-]/g, "");
      if (/^\+?\d{6,15}$/.test(number)) return number;
    }
  }
  return "";
}

function prepareFacilities(elements, anchorLat, anchorLon) {
  const places = elements.map(el => {
    const tags = el.tags || {};
    const {lat, lon} = getCoordinates(el);
    return {
      name: tags.name || tags["name:en"] || "Unnamed medical facility",
      type: facilityType(tags),
      phone: facilityPhone(tags),
      address: [tags["addr:street"], tags["addr:suburb"], tags["addr:city"]].filter(Boolean).join(", "),
      lat,
      lon,
      distance: Number.isFinite(anchorLat) && Number.isFinite(anchorLon) ? distanceKm(anchorLat, anchorLon, lat, lon) : Number.POSITIVE_INFINITY
    };
  }).filter(p => p.type && Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.distance <= radiusKm);

  const unique = new Map();
  for (const place of places) {
    const key = `${place.type}|${place.name}|${place.lat.toFixed(5)}|${place.lon.toFixed(5)}`;
    const existing = unique.get(key);
    if (!existing) unique.set(key, place);
    else {
      existing.phone ||= place.phone;
      existing.address ||= place.address;
    }
  }
  return [...unique.values()].sort((a, b) => a.distance - b.distance);
}

function facilityActions(place) {
  const coordinates = `${place.lat},${place.lon}`;
  const destination = encodeURIComponent(coordinates);
  const name = escapeHTML(place.name);
  const lookup = encodeURIComponent(`${place.name} ${place.address} near ${coordinates}`);
  const phoneIcon = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3h4l2 5-3 2a16 16 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2Z"/></svg>';
  const call = place.phone
    ? `<a href="tel:${place.phone}" aria-label="Call ${name} at ${place.phone}">${phoneIcon}Call</a>`
    : `<a href="https://www.google.com/maps/search/?api=1&amp;query=${lookup}" target="_blank" rel="noopener noreferrer" aria-label="Find number for ${name} on Google Maps">${phoneIcon}Find number</a>`;
  return `<div class="facility-contact">
    <p>${place.phone || "No phone number listed"}</p>
    <div class="facility-actions">
      ${call}
      <a class="facility-directions" href="https://www.google.com/maps/dir/?api=1&amp;destination=${destination}" target="_blank" rel="noopener noreferrer" aria-label="Get directions to ${name} in Google Maps">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 2 10 10-10 10L2 12Z M9 15v-4h7m-3-3 3 3-3 3"/></svg>Get directions
      </a>
    </div>
  </div>`;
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
      ${facilityActions(place)}
    </article>`;
  }).join("");
}

function renderFacilities(places, origin) {
  results.replaceChildren();
  const groups = [
    ["Blood bank", "Blood banks", "bloodBankResultsTitle"],
    ["Hospital", "Hospitals", "hospitalResultsTitle"]
  ];
  const counts = [];
  for (const [type, title, id] of groups) {
    const list = places.filter(place => place.type === type);
    counts.push(list.length);
    const section = document.createElement("section");
    section.className = "facility-group";
    section.setAttribute("aria-labelledby", id);
    section.innerHTML = '<div class="facility-group-heading"><h2 id="' + id + '">' + title +
      ' within 15 km</h2><span>' + list.length + '</span></div><div class="facility-category-cards"></div>';
    const cards = section.lastElementChild;
    const more = document.createElement("button");
    more.type = "button";
    more.className = "btn btn-outline btn-small more-facilities";
    let shown = 0;
    function nextPage() {
      const batch = list.slice(shown, shown + 6);
      cards.insertAdjacentHTML("beforeend", renderFacilityCards(batch));
      shown += batch.length;
      more.hidden = shown >= list.length;
      more.textContent = "Show more " + title.toLowerCase() + " (" + shown + " of " + list.length + ")";
    }
    more.onclick = nextPage;
    nextPage();
    section.append(more);
    results.append(section);
  }
  facilityStatus.textContent = "Within 15 km of " + origin + " · Blood banks: " + counts[0] +
    " · Hospitals: " + counts[1] + ". Nearest first by straight-line distance.";
}

// Include response parsing in the timeout, including browsers without AbortSignal.timeout.
async function getJSON(url, options, milliseconds) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const request = async () => {
    const response = await fetch(url, { ...options, signal: controller?.signal, credentials: "omit" });
    if (!response.ok) throw new Error("Search returned HTTP " + response.status);
    return response.json();
  };
  let timer;
  try {
    return await Promise.race([request(), new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller?.abort();
        reject(new Error("Search timed out."));
      }, milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}

function validateData(data) {
  if (!Array.isArray(data?.elements) || data.remark) throw new Error("Incomplete search response.");
  return data;
}

let currentSearch = 0;
async function fetchFromOpenStreetMap(lat, lon, id = currentSearch) {
  // A bounding box limits the provider's work. prepareFacilities checks the exact radius.
  const dy = radiusKm / 110;
  const edge = Math.min(90, Math.abs(lat) + dy);
  const dx = dy / Math.cos(edge * Math.PI / 180);
  const bounds = Math.abs(lon) + dx >= 180
    ? `around:${radiusKm * 1000},${lat},${lon}`
    : [lat - dy, lon - dx, lat + dy, lon + dx].map(n => n.toFixed(5)).join(",");
  const query = `[out:json][timeout:7];(
    nwr["amenity"~"^(hospital|blood_bank)$"](${bounds});
    nwr["healthcare"~"^(hospital|blood_bank)$"](${bounds});
  );out center tags qt;`;
  for (const endpoint of [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter"
  ]) {
    try {
      return validateData(await getJSON(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: "data=" + encodeURIComponent(query)
      }, 9000));
    } catch {
      if (id !== currentSearch) throw new Error("Search replaced.");
      facilityStatus.textContent = "Trying another facility provider…";
    }
  }
  throw new Error("OpenStreetMap search is unavailable.");
}

function backup(payload, timeout) {
  return getJSON(config.url.replace(/\/$/, "") + "/functions/v1/nearby-facilities", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.anonKey },
    body: JSON.stringify(payload)
  }, timeout);
}

async function fetchFacilities(latitude, longitude, id = currentSearch) {
  try {
    return await fetchFromOpenStreetMap(latitude, longitude, id);
  } catch {
    if (id !== currentSearch) throw new Error("Search replaced.");
    facilityStatus.textContent = "Checking Lifeline’s backup search service…";
  }
  if (config?.url && config.anonKey) {
    try {
      return validateData(await backup({latitude, longitude}, 26000));
    } catch {
      console.warn("The nearby-facilities Supabase function could not be reached.");
    }
  }
  throw new Error("No search provider available.");
}

const placeForm = document.getElementById("placeSearch");
const choices = document.getElementById("placeChoices");
const placeName = document.getElementById("placeName");

function busy(active, gps = false) {
  button.disabled = active && gps;
  placeForm.querySelector("button[type=submit]").disabled = active && !gps;
  results.setAttribute("aria-busy", String(active));
}

async function searchAt(latitude, longitude, origin) {
  const id = ++currentSearch;
  busy(true, true);
  choices.replaceChildren();
  results.replaceChildren();
  facilityStatus.textContent = "Finding facilities within 15 km of " + origin + "…";
  try {
    const data = await fetchFacilities(latitude, longitude, id);
    if (id !== currentSearch) return;
    renderFacilities(prepareFacilities(data.elements, latitude, longitude), origin);
  } catch {
    if (id !== currentSearch) return;
    facilityStatus.textContent = "The directory is unavailable. Retry or open Google Maps with this search location.";
    const retry = document.createElement("button");
    retry.className = "btn btn-outline";
    retry.textContent = "Retry search";
    retry.onclick = () => searchAt(latitude, longitude, origin);
    results.append(retry);
    for (const category of ["Hospitals", "Blood banks"]) {
      const link = document.createElement("a");
      link.className = "btn btn-outline";
      link.textContent = category + " in Google Maps";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.href = "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(category + " near " + latitude.toFixed(4) + "," + longitude.toFixed(4));
      results.append(link);
    }
  } finally {
    if (id === currentSearch) {
      busy(false);
      facilityStatus.scrollIntoView?.({block: "nearest"});
    }
  }
}

function getPosition(highAccuracy) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject({code: 3}), 8000);
    navigator.geolocation.getCurrentPosition(pos => {
      clearTimeout(timer);
      resolve(pos.coords);
    }, error => {
      clearTimeout(timer);
      reject(error);
    }, {enableHighAccuracy: highAccuracy, timeout: 6500, maximumAge: highAccuracy ? 0 : 60000});
  });
}

button.addEventListener("click", async () => {
  const id = ++currentSearch;
  busy(false);
  results.replaceChildren();
  choices.replaceChildren();
  if (location.protocol === "file:") {
    facilityStatus.textContent = "Chrome blocks location on file pages. Open Lifeline with VS Code Live Server or HTTPS, or search by city.";
    return;
  }
  if (!window.isSecureContext || !navigator.geolocation) {
    facilityStatus.textContent = "Location is unavailable. Open Lifeline over HTTPS or search by city.";
    return;
  }
  busy(true, true);
  facilityStatus.textContent = "Getting your location… You can also search by city while you wait.";
  try {
    let coords;
    try { coords = await getPosition(false); }
    catch (error) {
      if (id !== currentSearch || error.code === 1) throw error;
      facilityStatus.textContent = "Trying a more accurate location…";
      coords = await getPosition(true);
    }
    if (id === currentSearch) await searchAt(coords.latitude, coords.longitude, coords.accuracy > 1000 ? "your approximate location" : "your location");
  } catch (error) {
    if (id !== currentSearch) return;
    facilityStatus.textContent = error.code === 1
      ? "Location is blocked. Allow location in your browser and device settings or search by city."
      : "We couldn't determine your location. Turn on location services or search by city.";
  } finally { if (id === currentSearch) busy(false); }
});

placeName.addEventListener("input", () => choices.replaceChildren());
placeForm.addEventListener("submit", async event => {
  event.preventDefault();
  const id = ++currentSearch;
  busy(false);
  const name = placeName.value.trim();
  if (name.length < 2) {
    facilityStatus.textContent = "Enter at least two letters of the city name.";
    return;
  }
  choices.replaceChildren();
  results.replaceChildren();
  busy(true);
  facilityStatus.textContent = "Looking up cities…";
  try {
    let data;
    try {
      data = await getJSON("https://geocoding-api.open-meteo.com/v1/search?name=" +
        encodeURIComponent(name) + "&count=6&language=en", {}, 6000);
    } catch (error) {
      if (id !== currentSearch || !config?.url || !config.anonKey) throw error;
      data = await backup({mode: "city", name}, 8000);
    }
    if (id !== currentSearch) return;
    const locations = (data.results || []).filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
    for (const place of locations) {
      const label = [place.name, place.admin1, place.country].filter(Boolean).join(", ");
      if (locations.length === 1) return searchAt(place.latitude, place.longitude, label + " (city centre)");
      const select = document.createElement("button");
      select.type = "button";
      select.className = "btn btn-outline btn-small";
      select.textContent = label;
      select.onclick = () => searchAt(place.latitude, place.longitude, label + " (city centre)");
      choices.append(select);
    }
    facilityStatus.textContent = locations.length ? "Choose a location to search within 15 km." : "No matching city found. Check the spelling or try a nearby town.";
    choices.firstElementChild?.scrollIntoView?.({block: "nearest"});
  } catch {
    if (id !== currentSearch) return;
    facilityStatus.textContent = "City lookup is unavailable. Try again or select Find near me.";
  } finally { if (id === currentSearch) busy(false); }
});
