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
  assert.match(config, /url:\s*""/);
  assert.match(config, /anonKey:\s*""/);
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

test("donor CSV export is limited to the signed-in user's own profile", async () => {
  const [app, index, readme] = await Promise.all([
    read("app.js"), read("index.html"), read("README.md")
  ]);
  assert.match(app, /from\("donors"\)[\s\S]*?\.eq\("user_id",currentUser\.id\)\.maybeSingle\(\)/);
  assert.match(app, /function exportDonorProfileCsv\(donor\)[\s\S]*?donor\.user_id!==currentUser\.id/);
  assert.match(app, /text\/csv;charset=utf-8/);
  assert.match(app, /text\.replace\(\/"\/g,'""'\)/);
  assert.ok(app.includes(String.raw`if(/^[\s]*[=+\-@]/.test(text))text=`));
  assert.match(app, /id="exportDonorCsv"/);
  assert.match(index, /id="profileContent"/);
  assert.match(readme, /CSV of their own profile[\s\S]*?keep the exported file private/);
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

test("sign-up immediately logs in when Supabase email confirmation is disabled", async () => {
  const [app, readme] = await Promise.all([read("app.js"), read("README.md")]);
  assert.match(app, /if\(data\.session\)[\s\S]*?currentUser=data\.user[\s\S]*?Account created and you are now logged in/);
  assert.match(app, /turn off Confirm email in your Supabase project's Authentication settings/);
  assert.match(readme, /turn off \*\*Confirm email\*\*[\s\S]*?signs the user in automatically/);
});

test("login accepts email or verified international phone and mobile fields stay separate", async () => {
  const [app, index, requests, readme] = await Promise.all([
    read("app.js"), read("index.html"), read("requests.html"), read("README.md")
  ]);
  assert.match(app, /credentials = isEmail \? \{email, password\} : \{phone: normalizedPhone, password\}/);
  assert.match(app, /!\/\^\\\+\[1-9\]\\d\{7,14\}\$\/\.test\(normalizedPhone\)/);
  assert.match(app, /signInWithPassword\(credentials\)/);
  assert.match(app, /isValidOptionalPhone\(donorPhone\)/);
  assert.match(app, /digits\.length <= 15/);
  assert.match(index, /id="authIdentifierLabel">Email address/);
  assert.match(index, /placeholder="Include country code, e\.g\. \+91 98765 43210"/);
  assert.match(index, /id="donorPhone"/);
  assert.match(index, /id="donorSharePhone"/);
  assert.match(index, /id="requestPhone"/);
  assert.match(index, /id="requestSharePhone"/);
  assert.match(requests, /Requester Mobile Number \(optional\)/);
  assert.match(requests, /phoneDigits > 15/);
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

test("GitHub Pages workflow deploys only the static frontend", async () => {
  const [workflow, readme] = await Promise.all([
    read(".github/workflows/deploy-pages.yml"), read("README.md")
  ]);
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /actions\/upload-pages-artifact@v3/);
  assert.match(workflow, /actions\/deploy-pages@v4/);
  assert.match(workflow, /run: npm test/);
  assert.match(workflow, /cp index\.html requests\.html smart-match\.html nearby\.html moderation\.html styles\.css app\.js supabase-config\.js _site\//);
  assert.doesNotMatch(workflow, /supabase-schema\.sql|supabase\/functions|tests\//);
  assert.match(readme, /Settings → Pages[\s\S]*GitHub Actions/);
});

test("nearby facilities page searches the 15 km area and handles browser execution", async () => {
  const [nearby, readme, index, requests, nearbyFunction, supabaseConfig] = await Promise.all([
    read("nearby.html"), read("README.md"), read("index.html"), read("requests.html"),
    read("supabase/functions/nearby-facilities/index.ts"), read("supabase/config.toml")
  ]);
  const inlineScripts = [...nearby.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1].trim())
    .filter(Boolean);
  assert.equal(inlineScripts.length, 1);
  new vm.Script(inlineScripts[0], {filename: "nearby.html inline script"});
  assert.match(nearby, /const radiusKm = 15/);
  assert.match(nearby, /tags\.healthcare === "blood_bank"/);
  assert.match(nearby, /functions\/v1\/nearby-facilities/);
  assert.match(nearby, /coordinates are sent to Lifeline's facility-search service and OpenStreetMap/);
  assert.match(requests, /functions\/v1\/nearby-facilities/);
  assert.doesNotMatch(requests, /https:\/\/overpass-api\.de\/api\/interpreter/);
  assert.match(nearbyFunction, /typeof latitude !== "number"[\s\S]*latitude < -90[\s\S]*longitude < -180/);
  assert.match(nearbyFunction, /const radiusMeters = 15000/);
  assert.match(nearbyFunction, /overpass-api\.de\/api\/interpreter/);
  assert.match(nearbyFunction, /overpass\.kumi\.systems\/api\/interpreter/);
  assert.match(supabaseConfig, /\[functions\.nearby-facilities\]\s+verify_jwt = false/);
  assert.match(nearby, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(nearby, /openstreetmap\.org\/copyright/);
  assert.match(nearby, /nearbyMenuToggle/);
  assert.match(index, /href="nearby\.html"/);
  assert.match(requests, /href="nearby\.html"/);
  assert.match(readme, /`nearby\.html`/);
  assert.match(readme, /supabase functions deploy nearby-facilities/);
});

test("smart matching uses potential ABO/Rh compatibility and is linked and deployed", async () => {
  const [matchPage, readme, index, requests, workflow] = await Promise.all([
    read("smart-match.html"), read("README.md"), read("index.html"),
    read("requests.html"), read(".github/workflows/deploy-pages.yml")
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
  assert.match(index, /href="smart-match\.html"/);
  assert.match(requests, /href="smart-match\.html"/);
  assert.match(workflow, /smart-match\.html/);
  assert.match(readme, /`smart-match\.html`/);
});

test("donor profile saves and successful offers appear in profile history automatically", async () => {
  const [app, notifyFunction] = await Promise.all([
    read("app.js"), read("supabase/functions/notify-request-owner/index.ts")
  ]);
  assert.match(app, /record_type:"donation",title:"Donor profile saved"/);
  assert.match(notifyFunction, /record_type: "response",\s+title: "Offer to help emailed"/);
  assert.match(app, /const donorHistory=history\.filter\(entry=>entry\.record_type==="donation"\|\|entry\.record_type==="response"\)/);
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
