import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {JSDOM} from "jsdom";

async function browser(t,key){
  const dom=new JSDOM('<button id="pushOpt"></button><p id="pushNote"></p>',{
    url:"https://example.org/lifeline/",runScripts:"outside-only"
  });
  const w=dom.window;
  t.after(()=>w.close());
  const alerts=[], calls=[];
  let current=null;
  const worker={
    showNotification(title,opts){alerts.push([title,opts.body]);},
    pushManager:{
      async getSubscription(){return current;},
      async subscribe(){
        current={toJSON:()=>({endpoint:"https://example.org/test"}),unsubscribe:async()=>{current=null;}};
        return current;
      }
    }
  };
  w.matchMedia=()=>({matches:false});
  w.Notification={permission:"granted",requestPermission:async()=>"granted"};
  w.LIFELINE_SUPABASE_CONFIG={pushPublicKey:key};
  w.isSecureContext=true;
  w.navigator.serviceWorker={register:async()=>worker,ready:Promise.resolve(worker)};
  w.eval(await readFile("assets/response/install.js","utf8"));
  const emit=(name,detail)=>w.dispatchEvent(new w.CustomEvent("lifeline-"+name,{detail}));
  emit("session","user-a");
  await w.bindPush({rpc:async(name,args)=>{calls.push([name,args.p_enable]);return {};}});
  return {w,alerts,calls,emit,button:w.document.querySelector("#pushOpt")};
}

test("open-app alerts are opt-in, generic and stop after logout",async t=>{
  const {button,emit,alerts}=await browser(t);
  emit("inbox");assert.equal(alerts.length,0);
  await button.onclick();
  emit("inbox",{message:"private"});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(alerts,[["Lifeline","A community update is waiting in your dashboard."]]);
  emit("session",null);
  emit("inbox");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(alerts.length,1);
});

test("push registration and removal use the device RPC and suppress duplicate alerts",async t=>{
  const {button,emit,calls,alerts}=await browser(t,"AQID");
  await button.onclick();
  emit("inbox");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(alerts.length,0);
  await button.onclick();
  assert.deepEqual(calls,[["manage_device",true],["manage_device",false]]);
});
