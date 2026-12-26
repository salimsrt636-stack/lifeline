import { JSDOM } from "jsdom";
import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";

const workflow = await readFile("assets/js/workflow.js","utf8");
const requestPage = await readFile("requests.html","utf8");
const id = "00000000-0000-4000-8000-000000000001";
const request = {id,status:"open",hospital:"City Hospital",city:"Test",blood_group:"O+",units:1,needed_by:"2099-01-01"};
const tick = () => new Promise(resolve=>setImmediate(resolve));

test("reset targets the public homepage and waits for Supabase recovery before changing a password",async t=>{
  const dom=new JSDOM(await readFile("index.html","utf8"),{runScripts:"outside-only",url:"http://127.0.0.1:5502/index.html#reset-password"});
  const w=dom.window;
  t.after(()=>w.close());
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  let notify,redirect,password;
  const auth={
    onAuthStateChange(fn){notify=fn;},
    getSession:()=>new Promise(()=>{}),
    async resetPasswordForEmail(email,options){redirect=options.redirectTo;return {};},
    async updateUser(input){password=input.password;return {};}
  };
  w.supabase={createClient:()=>({auth})};
  w.eval(await readFile("supabase-config.js","utf8"));
  w.eval(workflow);
  w.eval(await readFile("app.js","utf8"));
  const get=id=>w.document.getElementById(id);
  assert.equal(get("recoveryForm").dataset.mode,"request");
  assert.match(get("recoveryMessage").textContent,/expired/);
  get("recoveryEmail").value="test@example.org";
  get("recoverySubmit").click();
  await tick();
  assert.equal(redirect,"https://salimsrt636-stack.github.io/lifeline/");
  assert.equal(password,undefined);
  notify("PASSWORD_RECOVERY",{user:{id:"owner"}});
  assert.equal(get("recoveryForm").dataset.mode,"update");
  get("recoveryPassword").value="example-only";
  get("recoverySubmit").click();
  await tick();
  assert.equal(password,"example-only");
  assert.equal(get("recoveryDialog").open,false);
});

test("home page clears private drafts and location when the account signs out",async t=>{
  const dom = new JSDOM(await readFile("index.html","utf8"),{runScripts:"outside-only",url:"https://example.org/"});
  const w = dom.window;
  t.after(()=>w.close());
  let onAuth;
  const client={
    auth:{
      getSession:async()=>({data:{session:{user:{id:"owner"}}}}),
      onAuthStateChange(fn){onAuth=fn;}
    },
    from(){return {select(){return this;},eq(){return this;},order(){return {data:[]};},maybeSingle(){return {data:null};}};}
  };
  w.supabase={createClient:()=>client};
  w.LIFELINE_SUPABASE_CONFIG={url:"test",anonKey:"test"};
  w.eval(workflow);
  w.eval(await readFile("app.js","utf8"));
  await tick();
  const get=id=>w.document.getElementById(id);
  assert.equal(get("navDashboard").classList.contains("hidden"),false);
  get("heroRequest").click();
  get("requestName").value="Private";
  get("donorLatitude").value="12";
  get("authPassword").value="private";
  onAuth("SIGNED_OUT",null);
  for(const id of ["requestName","donorLatitude","authPassword"])assert.equal(get(id).value,"");
  assert.equal(get("requestModal").classList.contains("hidden"),true);
});

async function openPage(t, query, signedIn=false) {
  const dom = new JSDOM(requestPage,{runScripts:"outside-only",url:"https://example.org/app/requests.html"+query});
  const w = dom.window;
  t.after(()=>w.close());
  const calls = [];
  const client = {
    auth:{onAuthStateChange(){},getSession:async()=>({data:{session:signedIn ? {user:{id:"owner"}} : null}})},
    from(table) {
      return {data:table==="request_contacts" ? [{request_id:id,patient_name:"Private"}] : [request,{...request,id:"other",hospital:"Other clinic"}],
        select(){return this;},order(){return this;},eq(){return this;}};
    },
    async rpc(name,args){calls.push({name,args}); return {data:id};},
    functions:{invoke:async()=>{throw Error("offline");}}
  };
  w.HTMLElement.prototype.scrollIntoView = ()=>{};
  w.supabase = {createClient:()=>client};
  w.LIFELINE_SUPABASE_CONFIG = {url:"test",anonKey:"test"};
  w.eval(workflow);
  w.eval(w.document.querySelector("script:not([src])").textContent);
  await tick();
  return {w, calls, get:sel=>w.document.querySelector(sel)};
}

test("shared links show only the selected listing and keep query strings and login fragments private", async t=>{
  const {w,get} = await openPage(t,"?request="+id+"&edit=private#session");
  assert.match(get("#requestList").textContent,/City Hospital/);
  assert.doesNotMatch(get("#requestList").textContent,/Other clinic/);
  assert.equal(get("#requestFormSection").hidden,true);
  let shared;
  w.navigator.share = async data=>{shared=data;};
  get("[data-share-request]").click();
  assert.equal(shared.url,"https://example.org/app/requests.html?request="+id);
  assert.equal(get('#requestList a[href*="#login"]').search,"?request="+id);
});

test("unavailable shared links never substitute another request",async t=>{
  const {get} = await openPage(t,"?request=missing");
  assert.match(get("#requestList").textContent,/unavailable/);
  assert.equal(get("[data-share-request]"),null);
});

test("signup reports a failed profile save instead of implying it succeeded",async t=>{
  const dom=new JSDOM(await readFile("index.html","utf8"),{
    runScripts:"outside-only",url:"https://example.org/"
  });
  const {window}=dom;
  t.after(()=>window.close());
  const user={id:"new-user",email:"new@example.org",user_metadata:{full_name:"New User"}};
  const client={
    auth:{
      onAuthStateChange(){},
      getSession:()=>new Promise(()=>{}),
      async signUp(){return {data:{user,session:{user}},error:null};}
    },
    from(){return {upsert:async()=>({error:new Error("profile write denied")})};}
  };
  window.supabase={createClient:()=>client};
  window.LIFELINE_SUPABASE_CONFIG={url:"https://example.org",anonKey:"public-key"};
  window.eval(workflow);
  window.eval(await readFile("app.js","utf8"));
  const get=id=>window.document.getElementById(id);
  get("authName").value="New User";
  get("authEmail").value="new@example.org";
  get("authPassword").value="strong-password";
  get("authForm").dispatchEvent(new window.Event("submit",{bubbles:true,cancelable:true}));
  await tick();
  assert.match(get("authMessage").textContent,/Account created, but your profile could not be saved: profile write denied/);
  assert.doesNotMatch(get("authMessage").textContent,/Account created and you are now logged in/);
});

test("homepage assistant returns a safe internal link and keeps answers local",async t=>{
  const dom=new JSDOM(await readFile("index.html","utf8"),{
    runScripts:"outside-only",url:"https://example.org/"
  });
  const {window}=dom;
  t.after(()=>window.close());
  window.LIFELINE_SUPABASE_CONFIG={url:"https://example.org",anonKey:"test-key"};
  window.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getSession:()=>new Promise(()=>{})},
    from(){return {select(){return this;},order:async()=>({data:[]})};}
  })};
  window.eval(await readFile("assets/response/assistant.js","utf8"));
  window.eval(workflow);
  window.eval(await readFile("app.js","utf8"));
  const get=id=>window.document.getElementById(id);
  get("homeAssistantQuestion").value="Find O+ donors near me";
  get("homeAssistantForm").dispatchEvent(new window.Event("submit",{bubbles:true,cancelable:true}));
  const result=get("homeAssistantAnswer");
  assert.equal(result.hidden,false);
  assert.match(result.textContent,/recipient group \(O\+\)/);
  assert.equal(result.querySelector("a").getAttribute("href"),"smart-match.html?group=O%2B");
  assert.equal(window.document.querySelectorAll("#homeAssistantAnswer script").length,0);
});

test("cancelling an edit clears private fields and duplicate submits save once even if email fails",async t=>{
  const {w,get,calls} = await openPage(t,"?edit="+id,true);
  assert.equal(get("#requestName").value,"Private");
  get("#cancelEdit").click();
  assert.equal(w.location.search,"");
  assert.equal(get("#requestName").value,"");
  for(const [field,value] of Object.entries({Name:"Test",Blood:"A+",Location:"Clinic",City:"Test",Urgency:"2",Units:"1",Phone:"abc"}))
    get("#request"+field).value=value;
  const form=get("#requestForm");
  form.requestSubmit();
  await tick();
  assert.equal(calls.length,0);
  get("#requestPhone").value="+91 99999 00000";
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  assert.deepEqual(calls.map(call=>call.name),["save_blood_request","advance_sos"]);
  assert.equal(calls[1].args.p_request,id);
  assert.equal(calls[0].args.p_id,null);
  assert.equal(calls[0].args.p_share,false);
  assert.match(get("#requestMessage").textContent,/published.*could not be confirmed/);
});
