import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JSDOM} from "jsdom";

test("community dashboard controls, consent, awards and sign-out", async t=>{
  const w=new JSDOM(await readFile("dashboard.html","utf8"),{runScripts:"outside-only"}).window;
  t.after(()=>w.close());
  const $=s=>w.document.querySelector(s);
  const calls=[];
  const row={id:"r",group:"B+",hospital:"<img src=x>",units:3,received:0,accepted:1,notified:2,offers:1,travel:0,confirmed:0};
  const data={count:0,sos:[row],groups:[{title:"<img>",code:"SECRET",size:1,id:"g"}],offers:[row]};
  w.eval(await readFile("assets/response/community.js","utf8"));
  const care=w.LifelineCommunity({rpc:async(name,args)=>{
    if(name==="care_dashboard")return {data};
    calls.push(args);return {data:1};
  }},()=>{});
  await care.load();
  assert.match($("#careLive").textContent,/3 remaining/);
  assert.equal($("#care img"),null);
  w.confirm=()=>false;
  $('[data-op="withdraw"]').click();
  assert.equal(calls.length,0);
  w.confirm=()=>true;
  for(const op of ["travel","withdraw","received","backup"]){
    $('[data-op="'+op+'"]').click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls.at(-1).op,op);
  }
  $('[data-panel="plan"]').click();
  const form=$('[data-op="available"]');
  form.elements.val.value="2099-01-01T11:00";
  form.elements.extra.value="2099-01-01T10:00";
  form.requestSubmit();
  assert.match($("#careMessage").textContent,/24 hours/);
  form.elements.extra.value="2099-01-01T13:00";
  form.requestSubmit();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.at(-1).op,"available");
  $('[data-panel="awards"]').click();
  assert.equal($('[data-op="certificate"]'),null);
  data.count=1;
  await care.load();
  assert.ok($('[data-op="certificate"]'));
  $('[data-panel="groups"]').click();
  assert.equal($("#care img"),null);
  assert.match($("#careBody").textContent,/SECRET/);
  care.reset();
  assert.equal($("#care").hidden,true);
  assert.doesNotMatch($("#care").outerHTML,/SECRET/);
});
