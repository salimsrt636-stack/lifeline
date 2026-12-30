import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = relativePath => readFile(path.join(root, relativePath), "utf8");

test("browser pages share one Supabase configuration", async () => {
  const [app, requests, config] = await Promise.all([
    read("app.js"), read("requests.html"), read("supabase-config.js")
  ]);
  assert.match(app, /window\.LIFELINE_SUPABASE_CONFIG/);
  assert.match(requests, /window\.LIFELINE_SUPABASE_CONFIG/);
  assert.doesNotMatch(app, /const SUPABASE_(URL|ANON_KEY)\s*=/);
  assert.match(config, /url:\s*(""|"[^"]*")/);
  assert.match(config, /anonKey:\s*(""|"[^"]*")/);
});

test("browser pages require Supabase and do not use local or fabricated records", async () => {
  const [app, requests, index, readme] = await Promise.all([
    read("app.js"), read("requests.html"), read("index.html"),
    read("README.md")
  ]);
  for (const [file, source] of [["app.js", app], ["requests.html", requests]]) {
    assert.doesNotMatch(source, /localStorage|sessionStorage/i, `${file} must not persist app data locally`);
    assert.doesNotMatch(source, /\bdemo\b|DEMO_KEY|seedDemo/i, `${file} must not contain demo behavior`);
  }
  assert.doesNotMatch(`${index}\n${readme}`, /demo mode|browser demo store|demo accounts/i);
  assert.match(index, /Supabase configuration is required/);
  await assert.rejects(read("privacy.html"), {code:"ENOENT"});
});

test("homepage impact features use live listings and keep donor-map coordinates local", async () => {
  const [index, app, readme] = await Promise.all([
    read("index.html"), read("app.js"), read("README.md")
  ]);
  assert.match(index, /COMMUNITY SNAPSHOT[\s\S]*id="statDonors" aria-live="polite"[\s\S]*id="statRequests" aria-live="polite"/);
  assert.match(index, /href="#find-donors"/);
  assert.match(index, /id="heroRequest"/);
  assert.match(index, /id="donorMapPins"/);
  assert.match(index, /illustrative journey, not a real case/);
  assert.match(app, /Math\.round\(latitude\*100\)\/100/);
  assert.match(app, /Math\.round\(longitude\*100\)\/100/);
  assert.match(app, /names, blood groups, and contact details are not shown/);
  assert.doesNotMatch(`${index}\n${app}`, /leaflet|tile\.openstreetmap|tileLayer/i);
  assert.match(readme, /donor coordinates are not sent to a map-tile provider/);
});

test("profile keeps essential actions and omits the donor CSV export", async () => {
  const [app, index, styles, readme] = await Promise.all([
    read("app.js"), read("index.html"), read("assets/response/centre.css"), read("README.md")
  ]);
  assert.doesNotMatch(app, /exportDonorProfileCsv|exportDonorCsv|text\/csv/);
  assert.match(app, /id="editDonor"/);
  assert.match(app, /id="profileRequest"/);
  assert.match(app, /id="signOutBtn"/);
  assert.match(app, /id="deleteAccountBtn">Delete account</);
  assert.match(app, /id="removeDonorProfile"/);
  assert.match(styles, /\.profile-actions\{display:grid;grid-template-columns:repeat\(2/);
  assert.match(index, /id="profileContent"/);
  assert.doesNotMatch(readme, /download a CSV|exported file/i);
});

test("homepage FAQs are expandable and linked in the shared menu", async () => {
  const [index, ui, styles] = await Promise.all([
    read("index.html"), read("assets/response/ui.js"), read("styles.css")
  ]);
  assert.match(index, /<section class="section faq-section" id="faq">/);
  assert.equal((index.match(/<details><summary>/g) || []).length, 5);
  assert.match(index, /<a href="#faq">FAQs<\/a>/);
  assert.match(ui, /\["index\.html#faq","FAQs"/);
  assert.match(styles, /\.faq-list details\[open\] summary::after/);
  assert.match(styles, /@media\(max-width:650px\)\{\.faq-list\{grid-template-columns:1fr\}/);
});

test("removed privacy page is not linked or deployed", async () => {
  const files = [
    "index.html", "requests.html", "smart-match.html", "nearby.html",
    "moderation.html", ".github/workflows/deploy-pages.yml", "README.md"
  ];
  const sources = await Promise.all(files.map(read));
  for (const [index, source] of sources.entries()) {
    assert.doesNotMatch(source, /privacy\.html|Privacy & data/i, `${files[index]} must not link to the removed page`);
  }
});

test("shared profile settings are available from every page", async () => {
  const pages = [
    "index.html", "requests.html", "smart-match.html", "nearby.html",
    "dashboard.html", "response.html", "moderation.html"
  ];
  const sources = await Promise.all(pages.map(read));
  for (const [index, source] of sources.entries()) {
    assert.match(source, /href="assets\/response\/centre\.css"/, pages[index]);
    assert.match(source, /src="assets\/response\/ui\.js"/, pages[index]);
  }
  const [ui, css] = await Promise.all([
    read("assets/response/ui.js"), read("assets/response/centre.css")
  ]);
  assert.match(ui, /class="settings-trigger" id="settingsTrigger"/);
  assert.match(ui, /class="account-trigger" href="index\.html\?openSettings=1#profile"/);
  assert.match(ui, /id="settingsDialog" class="settings-dialog"/);
  assert.match(ui, /href="index\.html\?openSettings=1#email-preferences"/);
  assert.doesNotMatch(ui.match(/<dialog id="settingsDialog"[\s\S]*?<\/dialog>/)?.[0] || "", /dashboard\.html|Notifications/);
  assert.doesNotMatch(ui.match(/role="toolbar" aria-label="Site controls"[\s\S]*?<\/div><\/div>/)?.[0] || "", /Live map|Demand|Assistant/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*?\.settings-trigger\{width:40px;height:40px/);
});

test("sign-up immediately logs in when Supabase email confirmation is disabled", async () => {
  const [app, readme] = await Promise.all([read("app.js"), read("README.md")]);
  assert.match(app, /if\(data\.session\)[\s\S]*?currentUser=data\.user[\s\S]*?Account created and you are now logged in/);
  assert.match(app, /Check your inbox for a confirmation link/);
  assert.match(readme, /turn off \*\*Confirm email\*\*[\s\S]*?signs the user in automatically/);
});

test("login accepts email or verified international phone and mobile fields stay separate", async () => {
  const [app, index, requests, readme] = await Promise.all([
    read("app.js"), read("index.html"), read("requests.html"), read("README.md")
  ]);
  assert.match(app, /credentials = isEmail \? \{email, password\} : \{phone: normalizedPhone, password\}/);
  assert.match(app, /!\/\^\\\+\[1-9\]\\d\{7,14\}\$\/\.test\(normalizedPhone\)/);
  assert.match(app, /signInWithPassword\(credentials\)/);
  assert.match(app, /validContactNumber\(donorPhone\)/);
  assert.match(await read("assets/js/workflow.js"), /digits >= 7 && digits <= 15/);
  assert.match(index, /id="authIdentifierLabel">Email address/);
  assert.match(index, /placeholder="Include country code, e\.g\. \+91 98765 43210"/);
  assert.match(index, /id="donorPhone"/);
  assert.match(index, /id="donorSharePhone"/);
  assert.match(index, /id="requestPhone"/);
  assert.match(index, /id="requestSharePhone"/);
  assert.match(requests, /Requester Mobile Number \(optional\)/);
  assert.match(requests, /saveBloodRequest\(supabaseClient, requestForm/);
  assert.match(readme, /registered and verified as the Supabase Auth phone identity/);
});

test("donor photos have public display but owner-scoped storage writes", async () => {
  const [schema, app, index, readme, deletion] = await Promise.all([
    read("supabase-schema.sql"), read("app.js"), read("index.html"),
    read("README.md"), read("supabase/functions/delete-account/index.ts")
  ]);
  assert.match(schema, /values \('donor-avatars', 'donor-avatars', true, 2097152, array\['image\/jpeg', 'image\/png', 'image\/webp'\]\)/);
  assert.match(schema, /bucket_id = 'donor-avatars' and \(storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
  assert.match(schema, /create policy "donor_avatars_select_own" on storage\.objects[\s\S]*?for select to authenticated/);
  assert.match(schema, /create policy "donor_avatars_delete_own" on storage\.objects[\s\S]*?for delete to authenticated/);
  assert.match(schema, /avatar_path, avatar_key/);
  const publicDonorsView = schema.match(/create or replace view public\.public_donors as([\s\S]*?)from public\.donors/)?.[1] || "";
  assert.match(publicDonorsView, /reviewed_at is not null as reviewed,\s+avatar_path, avatar_key/);
  assert.match(schema, /grant insert \(user_id, display_name, avatar_path, avatar_key/);
  assert.match(app, /prepareAvatarImage[\s\S]*512[\s\S]*image\/jpeg/);
  assert.match(app, /storage\.from\("donor-avatars"\)\.upload/);
  assert.match(index, /id="donorAvatarFile" type="file"/);
  assert.match(index, /data-avatar-key="person-6"/);
  assert.match(readme, /public Supabase `donor-avatars` bucket/);
  assert.match(deletion, /avatarStorage\.list\(user\.id/);
});

test("donor permission repair keeps profile writes owner-scoped and column-limited", async () => {
  const [migration, readme] = await Promise.all([
    read("supabase/migrations/202612250001_donor_permissions.sql"), read("README.md")
  ]);
  assert.match(migration, /create policy donors_insert_own[\s\S]*?auth\.uid\(\) = user_id/);
  assert.match(migration, /create policy donors_update_own[\s\S]*?auth\.uid\(\) = user_id/);
  assert.match(migration, /revoke select on public\.donors from public, anon, authenticated/);
  assert.match(migration, /revoke insert, update, delete on public\.donors from public, anon, authenticated/);
  assert.match(migration, /revoke insert \(id, reviewed_at, moderation_hidden, created_at, updated_at, location_saved_at\)/);
  assert.match(migration, /revoke update \(id, reviewed_at, moderation_hidden, created_at, updated_at, location_saved_at\)/);
  assert.match(migration, /grant insert \(user_id, display_name, avatar_path, avatar_key, blood_group, city, phone, share_phone, receive_request_emails, available, note, latitude, longitude\)/);
  assert.match(migration, /grant update \(user_id, display_name, avatar_path, avatar_key, blood_group, city, phone, share_phone, receive_request_emails, available, note, latitude, longitude\)/);
  assert.match(migration, /grant delete on public\.donors to authenticated/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
  assert.match(readme, /permission denied for table donors[\s\S]*?202612250001_donor_permissions\.sql/);
});

test("GitHub Pages workflow deploys only the static frontend", async () => {
  const [workflow, readme] = await Promise.all([
    read(".github/workflows/deploy-pages.yml"), read("README.md")
  ]);
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /actions\/upload-pages-artifact@v3/);
  assert.match(workflow, /actions\/deploy-pages@v4/);
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /enablement: true/);
  assert.match(workflow, /cp index\.html requests\.html smart-match\.html nearby\.html moderation\.html styles\.css app\.js supabase-config\.js _site\//);
  assert.match(workflow, /mkdir -p _site\/assets\/js/);
  assert.match(workflow, /cp assets\/js\/nearby\.js _site\/assets\/js\/nearby\.js/);
  assert.doesNotMatch(workflow, /supabase-schema\.sql|supabase\/functions|tests\//);
  assert.match(readme, /Settings → Pages[\s\S]*GitHub Actions/);
});

test("nearby facilities page searches the 15 km area and handles browser execution", async () => {
  const [nearby, nearbyScript, readme, index, requests, nearbyFunction, supabaseConfig] = await Promise.all([
    read("nearby.html"), read("assets/js/nearby.js"), read("README.md"),
    read("index.html"), read("requests.html"),
    read("supabase/functions/nearby-facilities/index.ts"), read("supabase/config.toml")
  ]);
  assert.doesNotMatch(nearby, /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i);
  assert.match(nearby, /<script src="assets\/js\/nearby\.js"><\/script>/);
  new vm.Script(nearbyScript, {filename: "assets/js/nearby.js"});
  assert.match(nearbyScript, /const radiusKm = 15/);
  assert.match(nearbyScript, /tags\.healthcare === "blood_bank"/);
  assert.match(nearbyScript, /functions\/v1\/nearby-facilities/);
  assert.match(nearby, /Your coordinates are sent to OpenStreetMap and, if necessary, Lifeline’s backup search service/);
  assert.match(nearby, /id="findNearby"/);
  assert.match(nearby, /Blood banks within 15 km/);
  assert.match(nearby, /Hospitals within 15 km/);
  assert.match(nearby, /@supabase\/supabase-js@2/);
  assert.match(nearby, /src="supabase-config\.js"/);
  assert.doesNotMatch(nearby, /districtSearchForm|districtState|districtName|state and district/i);
  assert.match(requests, /href="nearby\.html"/);
  assert.doesNotMatch(requests, /functions\/v1\/nearby-facilities/);
  assert.doesNotMatch(requests, /https:\/\/overpass-api\.de\/api\/interpreter/);
  assert.match(nearbyFunction, /typeof latitude !== "number"[\s\S]*latitude < -90[\s\S]*longitude < -180/);
  assert.match(nearbyFunction, /const radiusMeters = 15000/);
  assert.doesNotMatch(nearbyFunction, /admin_level|placeNamePattern|payload\.state|payload\.district/);
  assert.match(nearbyFunction, /maps\.vk\.com\/osm\/tools\/overpass\/api\/interpreter/);
  assert.match(nearbyFunction, /overpass\.private\.coffee\/api\/interpreter/);
  assert.match(supabaseConfig, /\[functions\.nearby-facilities\]\s+verify_jwt = false/);
  assert.match(nearbyScript, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(nearbyScript, /location\.protocol === "file:"[\s\S]*Chrome blocks location on file pages/);
  assert.match(nearbyScript, /location\.protocol === "file:"[\s\S]*VS Code Live Server or HTTPS/);
  assert.match(nearbyScript, /nearby-facilities Supabase function could not be reached/);
  assert.match(nearby, /openstreetmap\.org\/copyright/);
  assert.match(nearby, /nearbyMenuToggle/);
  assert.doesNotMatch(nearby, /leaflet|tileLayer|facilityMap|facilityLat|data-facility-marker|Show on map/i);
  assert.doesNotMatch(nearby, /google\.com\/maps/i);
  assert.doesNotMatch(requests, /google\.com\/maps/i);
  assert.match(requests, /Find nearby hospitals in Lifeline/);
  assert.match(index, /href="nearby\.html"/);
  assert.match(requests, /href="nearby\.html"/);
  assert.match(readme, /`nearby\.html`/);
  assert.match(readme, /supabase functions deploy nearby-facilities/);
});

async function nearbyContext(fetch) {
  const element = { addEventListener() {}, querySelectorAll: () => [] };
  const context = vm.createContext({
    document: { getElementById: () => element }, window: {}, fetch, AbortController, setTimeout, clearTimeout
  });
  vm.runInContext(await read("assets/js/nearby.js"), context);
  return context;
}

test("nearby results use mapped categories, preserve shared locations and enforce the radius", async () => {
  const { prepareFacilities } = await nearbyContext();
  const site = (amenity, lat = 0) => ({ lat, lon: 0, tags: { name: "Hospital Road", amenity } });
  const places = prepareFacilities([
    site("hospital"), site("blood_bank"), site("hospital"), site("cafe", 0.01), site("hospital", 0.2)
  ], 0, 0);
  assert.deepEqual(Array.from(places, p => p.type), ["Hospital", "Blood bank"]);
});

test("facility cards retain valid phone numbers and route to each facility's own coordinates", async () => {
  const { prepareFacilities, renderFacilityCards } = await nearbyContext();
  const hospital = { amenity:"hospital", name:'A & B "Clinic"' };
  const sites = prepareFacilities([
    {lat:12, lon:77, tags:{...hospital, "contact:phone":"+91 (80) 1234-5678;08012345679"}},
    {lat:12, lon:77, tags:hospital},
    {center:{lat:12.01,lon:77.02}, tags:{healthcare:"blood_bank", phone:"not available", mobile:"080-12345678"}},
    {lat:12.02, lon:77.03, tags:{amenity:"hospital", name:"Town", phone:'123456" onclick="bad()'}}
  ],12,77);
  assert.equal(sites.length,3);
  const cards=renderFacilityCards(sites);
  assert.match(cards,/href="tel:\+918012345678"/);
  assert.match(cards,/href="tel:08012345678"/);
  assert.match(cards,/A &amp; B &quot;Clinic&quot;/);
  assert.doesNotMatch(cards,/onclick=/);
  assert.match(cards,/Find number/);
  for(const site of sites) {
    assert.ok(cards.includes("destination="+encodeURIComponent(site.lat+","+site.lon)));
  }
});

test("nearby search recovers from an incomplete provider response without AbortSignal.timeout", async () => {
  const calls=[];
  const context=await nearbyContext(async url=>{
    calls.push(url);
    return {ok:true,json:async()=>calls.length===1?{elements:[],remark:"timeout"}:{elements:[{id:12}]}};
  });
  const data=await context.fetchFacilities(12,77);
  assert.equal(data.elements[0].id,12);
  assert.equal(calls.length,2);
  assert.match(calls[1],/overpass\.private\.coffee/);
});

test("nearby fallback distinguishes empty results from failed searches", async () => {
  let calls = 0;
  const context = await nearbyContext(async () => {
    calls++;
    return { ok: true, json: async () => ({ elements: [] }) };
  });
  const result = await context.fetchFromOpenStreetMap(0, 0);
  assert.equal(result.elements.length, 0);
  assert.equal(calls, 1);
  context.fetch = async () => ({ ok: false });
  await assert.rejects(context.fetchFromOpenStreetMap(0, 0), /unavailable/);
});

test("smart matching uses potential ABO/Rh compatibility and is linked and deployed", async () => {
  const [matchPage, readme, index, requests, dashboard, dashboardScript, workflow] = await Promise.all([
    read("smart-match.html"), read("README.md"), read("index.html"),
    read("requests.html"), read("dashboard.html"), read("assets/js/dashboard.js"),
    read(".github/workflows/deploy-pages.yml")
  ]);
  const scripts = [...matchPage.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(Boolean);
  assert.equal(scripts.length, 1);
  new vm.Script(scripts[0], {filename: "smart-match.html inline script"});
  assert.match(matchPage, /"O-": \["O-"\]/);
  assert.match(matchPage, /"AB\+": \["O-", "O\+", "A-", "A\+", "B-", "B\+", "AB-", "AB\+"\]/);
  assert.match(matchPage, /\.in\("blood_group", compatibleGroups\)/);
  assert.match(matchPage, /donor\.distance <= 15/);
  assert.match(matchPage, /blood bank must confirm donor eligibility and compatibility/);
  assert.doesNotMatch(matchPage, /google\.com\/maps/i);
  assert.match(index, /href="smart-match\.html"/);
  assert.match(requests, /href="smart-match\.html"/);
  assert.match(dashboard, /href="smart-match\.html"/);
  assert.match(matchPage, /href="dashboard\.html"/);
  assert.match(dashboardScript, /smart-match\.html\?group=\$\{encodeURIComponent\(r\.blood_group\)\}&city=\$\{encodeURIComponent\(r\.city\)\}/);
  assert.match(matchPage, /query\.get\("city"\)/);
  assert.match(workflow, /smart-match\.html/);
  assert.match(readme, /`smart-match\.html`/);
});

test("donor profile saves and successful offers appear in profile history automatically", async () => {
  const [app, notifyFunction] = await Promise.all([
    read("app.js"), read("supabase/functions/notify-request-owner/index.ts")
  ]);
  assert.match(app, /record_type:"account",title:"Donor profile saved"/);
  assert.match(notifyFunction, /record_type: "response",\s+title: "Offer to help emailed"/);
  assert.match(app, /const donorHistory=history\.filter\(entry=>entry\.record_type==="donation"\|\|entry\.record_type==="response"\|\|entry.title==="Donor profile saved"\)/);
  assert.match(app, /Donor activity/);
  assert.match(app, /Completed donations are not inferred by Lifeline/);
  assert.doesNotMatch(app, /escapeHTML\(status\)/);
});

test("all owned request contacts also require ownership of their parent request", async () => {
  const schema = await read("supabase-schema.sql");
  for (const operation of ["insert", "update", "delete"]) {
    const policy = schema.match(new RegExp(
      `create policy "request_contacts_${operation}_own"[\\s\\S]*?(?=drop policy|-- Public listings)`
    ))?.[0];
    assert.ok(policy, `missing ${operation} contact policy`);
    assert.match(policy, /request\.user_id = auth\.uid\(\)/);
  }
});

test("public requests do not expose the entered patient/requester name", async () => {
  const schema = await read("supabase-schema.sql");
  assert.match(schema, /select id, 'Community member'::text as patient_name/);
  assert.match(schema, /grant select \(id, user_id, blood_group, hospital, city, units, needed_by/);
  assert.doesNotMatch(schema, /grant select \(id, user_id, patient_name, blood_group/);
  assert.match(schema, /revoke select \(patient_name\) on public\.blood_requests from public, anon, authenticated/);
  assert.match(schema, /grant select, insert, update, delete on public\.request_contacts to authenticated/);
  assert.match(schema, /grant select on public\.open_blood_requests to anon, authenticated/);
});

test("moderated listings can be hidden without owner-controlled columns", async () => {
  const schema = await read("supabase-schema.sql");
  assert.match(schema, /foreign key \(request_id, user_id\)[\s\S]*references public\.blood_requests \(id, user_id\)/);
  assert.match(schema, /where moderation_hidden = false/);
  assert.match(schema, /reviewed_at = now\(\), moderation_hidden = true/);
  assert.doesNotMatch(schema.match(/grant update \(user_id, blood_group, hospital, city, units, needed_by, emergency, details, status\)[\s\S]*?to authenticated;/)?.[0] || "", /moderation_hidden/);
});

test("moderation RPCs enforce trusted moderator app metadata", async () => {
  const schema = await read("supabase-schema.sql");
  assert.equal((schema.match(/app_metadata'\s*->>\s*'role'\)\s+is distinct from 'moderator'/g) || []).length, 2);
  assert.match(schema, /revoke all on function public\.get_pending_reports\(\) from public, anon/);
  assert.match(schema, /grant execute on function public\.moderate_content_report\(uuid, text\) to authenticated/);
});

test("browser JavaScript and inline scripts parse", async () => {
  const app = await read("app.js");
  new vm.Script(app, { filename: "app.js" });
  for (const file of ["index.html", "requests.html", "smart-match.html", "nearby.html", "moderation.html"]) {
    const html = await read(file);
    const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
      .map(match => match[1].trim())
      .filter(Boolean);
    for (const [index, source] of scripts.entries()) {
      new vm.Script(source, { filename: `${file} inline script ${index + 1}` });
    }
  }
});

test("sensitive account deletion verifies the caller and deletes only that account", async () => {
  const fn = await read("supabase/functions/delete-account/index.ts");
  assert.match(fn, /userClient\.auth\.getUser\(\)/);
  assert.match(fn, /admin\.auth\.admin\.deleteUser\(user\.id\)/);
  assert.match(fn, /avatarStorage\.remove\(avatarPaths\)/);
  assert.doesNotMatch(fn, /deleteUser\([^)]*request/i);
});
