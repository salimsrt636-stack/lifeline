// Optional UI smoke test with jsdom and a simulated Supabase client.
const {JSDOM} = require("jsdom");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const read = file => fs.readFileSync(file,"utf8");
const dom = new JSDOM(read("dashboard.html"),{runScripts:"outside-only",pretendToBeVisual:true});
const {window:w} = dom;
const el = id => w.document.getElementById(id);
const wait = () => new Promise(resolve => setTimeout(resolve,20));
const records = {
  donors:{id:"d",blood_group:"A+",available:true},
  blood_requests:[{id:"r",hospital:"Clinic",city:"Bengaluru",blood_group:"O+",units:1,status:"open",needed_by:"2099-01-01"}],
  my_offers:[
    {id:"o",request_id:"r",incoming:true,decision:"pending",request_state:"open",donor_name:"<img src=x>",created_at:"2026-01-01"},
    {id:"outgoing",request_id:"other",incoming:false,decision:"accepted",request_state:"open",listing:"Other Clinic",requester_phone:"+919999900000",created_at:"2026-01-01"}
  ],
  donation_log:[],inbox:[{id:"n",message:"New offer",created_at:"2026-01-01",seen:false}],activity_history:[]
};
let auth;
let missingOffersFunction = false;
const client = {
  auth:{onAuthStateChange(fn){auth=fn;}},
  from(table){
    const data = records[table];
    return {data, select(){return this;},eq(){return this;},maybeSingle(){return this;},single(){return this;},order(){return this;},limit(){return this;},
      insert(record){data.push(record);return this;},
      update(record){Object.assign(Array.isArray(data)?data[0]:data,record);return this;}};
  },
  rpc(name,args){
    if(name==="my_offers"&&missingOffersFunction)
      return {data:null,error:{message:"Could not find the function public.my_offers without parameters in the schema cache"}};
    if(name==="decide_offer") records.my_offers[0].decision=args.p_decision;
    return {data:records.my_offers};
  }
};
w.LIFELINE_SUPABASE_CONFIG={url:"test",anonKey:"test"};
w.supabase={createClient:()=>client};
w.eval(read("assets/js/dashboard.js"));
async function run(){
  auth("INITIAL_SESSION",{user:{id:"u"}});
  await wait();
  assert.equal(el("workspace").hidden,false);
  assert.equal(el("owned").querySelector("img"),null);
  assert.equal(el("owned").querySelector('a[href="smart-match.html?group=O%2B&city=Bengaluru"]').textContent,"Find potential donors");
  assert.equal(el("outgoing").querySelector('a[href="tel:+919999900000"]').textContent,"Call requester · +919999900000");
  for(const action of ["pause","read"]){
    w.document.querySelector('[data-action="'+action+'"]').click();
    await wait();
  }
  let confirmation;
  w.confirm=message=>{confirmation=message;return false;};
  w.document.querySelector('[data-action="accepted"]').click();
  assert.match(confirmation,/shares your saved mobile number/);
  assert.equal(records.my_offers[0].decision,"pending");
  w.confirm=()=>true;
  w.document.querySelector('[data-action="accepted"]').click();
  await wait();
  assert.equal(records.donors.available,false);
  assert.equal(records.my_offers[0].decision,"accepted");
  assert.equal(el("inboxTitle").textContent,"Notifications (0)");
  el("donatedOn").value="2025-01-01";
  el("facility").value="Test Centre";
  el("logForm").requestSubmit();
  await wait();
  assert.match(el("donations").textContent,/Test Centre/);
  missingOffersFunction=true;
  el("refresh").click();
  await wait();
  assert.equal(el("workspace").hidden,false);
  assert.match(el("owned").textContent,/Offer status unavailable/);
  assert.match(el("outgoing").textContent,/Offer history is unavailable/);
  assert.match(el("sync").textContent,/Run supabase\/dashboard\.sql/);
  auth("SIGNED_OUT",null);
  assert.equal(el("workspace").hidden,true);
  assert.equal(el("donations").textContent,"");
  console.log("Dashboard DOM passed");
}
run().finally(()=>w.close());
