import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JSDOM} from "jsdom";

const read = path => readFile(path,"utf8");
const wait = () => new Promise(resolve=>setTimeout(resolve,30));
async function open(t,hash){
  const dom=new JSDOM(await read("response.html"),{url:"https://example.org/life/response.html#"+hash,runScripts:"outside-only",pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  const w=dom.window;
  w.scrollTo=()=>{};
  const calls=[];
  const data={
    my_offers:[{id:"offer",request_state:"open",decision:"accepted",incoming:false,listing:"Hospital",donor_name:"Volunteer"}],
    my_journeys:[],save_blood_request:"listing",
    demand_summary:{total:4,fulfilled:2,minutes:15,groups:{"B+":3},months:[{label:"Jan",donations:1,requests:4}]},
    open_blood_requests:[{city:"<test>",blood_group:"B+",units:3,emergency:true}],public_donors:[]
  };
  const db={
    auth:{onAuthStateChange(fn){fn("INITIAL_SESSION",{user:{id:"u"}});}},
    rpc:async (name,args)=>{calls.push({name,args});return {data:data[name]};},
    functions:{invoke:async()=>({data:{sent:1}})},
    from(table){return {select(){return this;},order(){return this;},range(){return {data:data[table]};}};}
  };
  w.LIFELINE_SUPABASE_CONFIG={url:"test",anonKey:"test"};
  w.supabase={createClient:()=>db};
  w.eval(await read("assets/js/workflow.js"));
  w.eval(await read("assets/response/assistant.js"));
  w.eval(await read("assets/response/centre.js"));
  await wait();
  return {w,calls,get:id=>w.document.getElementById(id)};
}
test("SOS requires confirmation, saves an emergency and links the right pin",async t=>{
  const {w,get,calls}=await open(t,"sos");
  for(const [key,value] of Object.entries({Name:"Private",Location:"Clinic",City:"Test",Blood:"B+"}))get("request"+key).value=value;
  w.confirm=()=>false;
  get("sosForm").requestSubmit();
  assert.equal(calls.length,0);
  w.confirm=()=>true;
  get("sosForm").requestSubmit();
  await wait();
  assert.equal(calls[0].args.p_emergency,true);
  assert.equal(calls[0].args.p_share,false);
  assert.match(get("sosResult").textContent,/1 matching/);
  assert.equal(get("sosResult").lastElementChild.search,"?pin=listing");
});
test("assistant keeps blood group links intact and never posts",async t=>{
  const {get,calls}=await open(t,"assistant");
  get("question").value="find AB+ donors near me";
  get("ask").requestSubmit();
  assert.equal(get("conversation").querySelector("a").search,"?group=AB%2B");
  get("question").value="urgent help";
  get("ask").requestSubmit();
  assert.equal(get("conversation").querySelector("a").hash,"#sos");
  assert.equal(calls.length,0);
});
test("analytics render counts and escape city names",async t=>{
  const {get}=await open(t,"insights");
  assert.match(get("indicators").textContent,/50%/);
  assert.equal(get("heat").querySelector("test"),null);
  assert.match(get("heat").textContent,/<test>/);
});
test("journeys require consent and round before sending, then clear on stop",async t=>{
  const {w,calls,get}=await open(t,"journey");
  w.navigator.geolocation={getCurrentPosition:fn=>fn({coords:{latitude:12.1234678,longitude:77.876543}})};
  const click=()=>get("journeyList").querySelector("button").click();
  w.confirm=()=>false;
  click();
  assert.ok(!calls.some(c=>c.name==="share_journey"));
  w.confirm=()=>true;
  click();
  await wait();
  const point=calls.find(c=>c.name==="share_journey");
  assert.equal(point.args.p_lat,12.123);
  assert.equal(point.args.p_lon,77.877);
  get("stopJourney").click();
  assert.equal(calls.at(-1).args.p_lat,null);
  assert.equal(calls.at(-1).args.p_lon,null);
});
test("settings opens useful account shortcuts and persists the appearance choice",async t=>{
  const dom=new JSDOM(await read("response.html"),{url:"https://example.org/life/response.html",runScripts:"outside-only",pretendToBeVisual:true});
  t.after(()=>dom.window.close());
  const w=dom.window;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  w.eval(await read("assets/response/ui.js"));
  w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
  const trigger=w.document.getElementById("settingsTrigger");
  trigger.click();
  const dialog=w.document.getElementById("settingsDialog");
  assert.equal(dialog.open,true);
  assert.ok(dialog.querySelector(".account-trigger"));
  assert.equal(dialog.querySelector("#settingsLogout").hidden,true);
  assert.equal(dialog.querySelector("#settingsLogin").hidden,false);
  assert.ok(dialog.querySelector('.settings-help a[href="index.html#contact"]'));
  assert.equal(w.document.querySelector('.account-trigger[aria-label="Open account profile"]').getAttribute("href"),"index.html?openSettings=1#profile");
  assert.equal(dialog.querySelector('a[href="index.html?openSettings=1#email-preferences"]').textContent.includes("Donor profile & privacy"),true);
  assert.equal(dialog.querySelector('a[href="dashboard.html"]'),null);
  assert.equal(dialog.querySelector('a[href="dashboard.html#inboxTitle"]'),null);
  assert.equal(w.document.querySelectorAll("header .quick-tools a").length,1);
  const dark=dialog.querySelector('[data-choice="dark"]');
  const light=dialog.querySelector('[data-choice="light"]');
  dark.click();
  assert.equal(w.document.documentElement.dataset.theme,"dark");
  assert.equal(w.localStorage.getItem("lifeline-theme"),"dark");
  light.click();
  assert.equal(w.document.documentElement.dataset.theme,"light");
  assert.equal(dark.getAttribute("aria-pressed"),"false");
  assert.equal(light.getAttribute("aria-pressed"),"true");
  let authChange,signedOut=false,profileOpened=false;
  w.LifelineUI.connect({auth:{onAuthStateChange(fn){authChange=fn;}}},{
    signOut(){signedOut=true;},openProfile(){profileOpened=true;}
  });
  authChange("SIGNED_IN",{user:{id:"test"}});
  assert.equal(w.document.querySelector('#siteMenu [data-site-auth="login"]').hidden,true);
  assert.equal(w.document.querySelector('#siteMenu [data-site-auth="signup"]').hidden,true);
  dialog.querySelector(".account-trigger").click();
  assert.equal(profileOpened,true);
  assert.equal(dialog.open,false);
  trigger.click();
  assert.equal(dialog.querySelector("#settingsLogout").hidden,false);
  assert.equal(dialog.querySelector("#settingsLogin").hidden,true);
  dialog.querySelector("#settingsLogout").click();
  assert.equal(signedOut,true);
  assert.equal(dialog.open,false);
  authChange("SIGNED_OUT",null);
  assert.equal(w.document.querySelector('#siteMenu [data-site-auth="login"]').hidden,false);
  assert.equal(w.document.querySelector('#siteMenu [data-site-auth="signup"]').hidden,false);
  trigger.click();
  w.document.getElementById("closeSettings").click();
  assert.equal(dialog.open,false);
  assert.ok(w.document.querySelector(".mobile-dock"));
  const styles=await read("assets/response/centre.css");
  assert.match(styles,/@media\(max-width:760px\)[\s\S]*?\.settings-trigger\{width:40px;height:40px/);
});

test("Nearby Care mobile menu reflects the signed-in Supabase session",async t=>{
  const dom=new JSDOM(await read("nearby.html"),{
    url:"https://example.org/life/nearby.html",runScripts:"outside-only",pretendToBeVisual:true
  });
  t.after(()=>dom.window.close());
  const w=dom.window;
  w.eval(await read("assets/response/ui.js"));
  w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
  let authChange;
  w.LifelineUI.connect({auth:{onAuthStateChange(fn){authChange=fn;}}});
  const login=w.document.querySelector('#siteMenu [data-site-auth="login"]');
  const signup=w.document.querySelector('#siteMenu [data-site-auth="signup"]');
  assert.ok(login);
  assert.ok(signup);
  authChange("INITIAL_SESSION",{user:{id:"member"}});
  assert.equal(login.hidden,true);
  assert.equal(signup.hidden,true);
  authChange("SIGNED_OUT",null);
  assert.equal(login.hidden,false);
  assert.equal(signup.hidden,false);
});
