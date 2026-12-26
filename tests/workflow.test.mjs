import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const read = path => readFile(path,"utf8");
const context = vm.createContext({});
vm.runInContext(await read("assets/js/workflow.js"),context);
test("an offer survives email failure and duplicates do not trigger email", async () => {
  let calls = 0;
  const client = {rpc:async () => ({data:true}),functions:{invoke:async () => {calls++; throw Error("offline");}}};
  assert.match(await context.submitHelpOffer(client,"request"),/delivery was not confirmed/);
  client.rpc = async () => ({data:false});
  assert.match(await context.submitHelpOffer(client,"request"),/already offered/);
  client.rpc = async () => ({error:Error("Expired")});
  await assert.rejects(context.submitHelpOffer(client,"request"),/Expired/);
  assert.equal(calls,1);
});
test("dashboard and assistant assets are available in local and Pages deployments", async () => {
  const workflow = await read(".github/workflows/deploy-pages.yml");
  const server = await read("serve.mjs");
  for (const file of ["dashboard.html","assets/dashboard.css","assets/js/dashboard.js","assets/js/workflow.js"]) {
    assert.ok(workflow.includes(file));
    assert.ok(server.includes(file));
    if (file.endsWith(".js")) new vm.Script(await read(file));
  }
  assert.ok(server.includes("assets/response/assistant.js"));
  assert.match(workflow,/cp -R assets\/response _site\/assets\/response/);
  new vm.Script(await read("assets/response/assistant.js"));
});
test("automatic updates pause when hidden and do not overlap", async () => {
  let tick, calls = 0;
  const document = {hidden:true,addEventListener(){}};
  const ctx = vm.createContext({document,setInterval:fn=>{tick=fn;}});
  vm.runInContext(await read("assets/js/workflow.js"),ctx);
  ctx.refreshWhileVisible(async () => calls++);
  await tick();
  assert.equal(calls,0);
  document.hidden=false;
  await Promise.all([tick(),tick()]);
  assert.equal(calls,1);
});
test("WhatsApp request cards use the public 24-hour default deadline", async () => {
  const context = vm.createContext({
    window:{LIFELINE_SUPABASE_CONFIG:{recoveryUrl:"https://example.org/lifeline/"}},
    location:{href:"https://example.org/lifeline/index.html"},
    URL,Date,Intl
  });
  vm.runInContext(await read("assets/js/workflow.js"),context);
  const item={
    id:"request-id",status:"Open",blood_group:"O+",units:2,city:"Bengaluru",
    created_at:new Date(Date.now()-1000).toISOString()
  };
  const card=context.requestCardData(item);
  assert.ok(card);
  assert.match(card.text,/O\+ · 2 units · Bengaluru/);
  assert.match(card.url,/request=request-id/);
  assert.equal(context.requestCardData({...item,status:"closed"}),null);
  assert.equal(context.requestCardData({...item,created_at:new Date(Date.now()-25*3600000).toISOString()}),null);
});
