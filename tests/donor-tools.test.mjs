import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JSDOM} from "jsdom";

const tick=()=>new Promise(r=>setImmediate(r));
const html=await readFile("dashboard.html","utf8");
const js=await readFile("assets/response/donor-tools.js","utf8");
async function setup(t){
 const {window:w}=new JSDOM(html,{runScripts:"outside-only",url:"https://example.org/lifeline/dashboard.html"});
 t.after(()=>w.close());
 const $=selector=>w.document.querySelector(selector);
 const calls=[],entries=[];
 const data={card:null,count:1,people:1,wall:[{id:"1",text:"<img src=x>",time:"2026-01-01"}],
 contacts:[{id:"f",code:"0123456789ABCDEF",expires:"2099-01-01"}],pending:[{id:"p",name:"Donor",place:"Clinic"}]};
 const db={
   async rpc(fn,args){
     if(fn==="donor_tools")return {data};
     calls.push([fn,args]);return {data:1};
   },
   from(table){
     assert.equal(table,"donor_journal");
     return {select(){return {order:async()=>({data:entries})};},
      insert(entry){entries.push({...entry,id:"record"});return {select:()=>({single:async()=>({data:entry})})};}};
   }
 };
 w.confirm=()=>true;
 w.eval(js);
 const tools=w.LifelineDonorTools(db,()=>{});
 await tools.load();
 return {tools,$,data,calls,entries,open:id=>$('[data-tab="'+id+'"]').click()};
}

test("private health records load only on demand, validate, save, and clear",async t=>{
 const {tools,$,entries,open}=await setup(t);
 open("diary");await tick();
 const f=$('[data-do="entry"]');
 f.elements.notes.value="Private note";
 f.elements.systolic.value="120";
 f.requestSubmit();await tick();
 assert.equal(entries.length,0);
 f.elements.diastolic.value="80";
 f.requestSubmit();await tick();
 assert.equal(entries[0].notes,"Private note");
 assert.match($("#toolsBody").textContent,/120\/80/);
 open("impact");
 assert.doesNotMatch($("#toolsBody").textContent,/Private note/);
 assert.equal($("#toolsBody img"),null);
 open("family");
 assert.match($("#toolsBody").textContent,/0123456789ABCDEF/);
 tools.reset();
 assert.equal($("#toolsBody").textContent,"");
 assert.equal($("#donorTools").hidden,true);
});

test("countdown, family consent forms and confirmed thank-you delivery controls",async t=>{
 const {tools,$,data,calls,open}=await setup(t);
 open("plan");
 const f=$('[data-do="reminder"]');
 f.elements.val.value="2099-03-01T10:00";
 f.requestSubmit();await tick();
 assert.equal(calls[0][0],"care_action");
 data.reminders=[{time:calls[0][1].val,id:"r"}];
 await tools.load(true);
 assert.match($("#toolTime").textContent,/d .*h .*m/);
 open("family");
 const join=$('[data-do="join"]');
 join.elements.val.value="Test";
 join.elements.extra.value="ABCDEF0123456789";
 join.requestSubmit();await tick();
 assert.equal(calls.at(-1)[1].extra,"ABCDEF0123456789");
 open("impact");
 const thank=$('[data-do="thank"]');
 thank.elements.val.value="Thank you";
 thank.requestSubmit();await tick();
 assert.equal(calls.at(-1)[1].op,"thank");
 assert.equal(calls.at(-1)[1].item,"p");
 open("card");
 assert.match($("#toolsBody").textContent,/donor profile/);
});
