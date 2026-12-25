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
test("dashboard assets are available in local and Pages deployments", async () => {
  const workflow = await read(".github/workflows/deploy-pages.yml");
  const server = await read("serve.mjs");
  for (const file of ["dashboard.html","assets/dashboard.css","assets/js/dashboard.js","assets/js/workflow.js"]) {
    assert.ok(workflow.includes(file));
    assert.ok(server.includes(file));
    if (file.endsWith(".js")) new vm.Script(await read(file));
  }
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
