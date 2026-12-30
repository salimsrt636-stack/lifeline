import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JSDOM} from "jsdom";

const html = await readFile("nearby.html", "utf8");
const script = await readFile("assets/js/nearby.js", "utf8");
const city = {name: "Mysuru", latitude: 12.3, longitude: 76.6};
const response = data => ({ok: true, json: async () => data});
const facilities = {elements: [
  {lat: 12.3, lon: 76.6, tags: {amenity: "hospital", name: "Test hospital"}},
  {lat: 12.301, lon: 76.6, tags: {healthcare: "blood_bank", name: "Test bank"}}
]};
const tick = () => new Promise(resolve => setImmediate(resolve));

function setup(t, getCurrentPosition, fetch) {
  const {window: w} = new JSDOM(html, {runScripts:"outside-only", url:"https://example.org/nearby.html"});
  t.after(() => w.close());
  w.isSecureContext = true;
  w.navigator.geolocation = {getCurrentPosition};
  w.LIFELINE_SUPABASE_CONFIG = {url:"https://example.org", anonKey:"test"};
  w.fetch = fetch;
  w.eval(script);
  w.document.querySelector("#placeName").value = city.name;
  return selector => w.document.querySelector(selector);
}

test("a single city match takes over a delayed GPS search", async t => {
  let finish;
  const $ = setup(t, resolve => {finish = resolve;}, async url =>
    response(url.includes("geocoding") ? {results:[city]} : facilities));
  $("#findNearby").click();
  $("#placeSearch button").click();
  await tick();
  finish({coords:{latitude:0, longitude:0}});
  await tick();
  assert.match($("#facilityStatus").textContent, /Mysuru.*Blood banks: 1.*Hospitals: 1/);
  assert.equal($("#findNearby").disabled, false);
});

test("blocked GPS and failed direct providers still allow city and facility backup", async t => {
  const requests = [];
  const $ = setup(t, (_, reject) => reject({code:1}), async (url, options) => {
    if (!url.endsWith("/nearby-facilities")) throw new Error("offline");
    const body = JSON.parse(options.body);
    requests.push(body);
    return response(body.mode === "city" ? {results:[city]} : facilities);
  });
  $("#findNearby").click();
  await tick();
  assert.match($("#facilityStatus").textContent, /Location is blocked/);
  $("#placeSearch button").click();
  await tick();
  assert.deepEqual(requests, [{mode:"city",name:"Mysuru"}, {latitude:12.3,longitude:76.6}]);
  assert.ok($(".facility-card"));
});
