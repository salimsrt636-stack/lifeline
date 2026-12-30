window.LifelineDonorTools = function(db,refresh){
  const $=id=>document.getElementById(id);
  const root=$("donorTools"),nav=$("toolsNav"),body=$("toolsBody"),note=$("toolsNote");
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const date=t=>new Date(t).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
  const btn=(op,label,id="")=>`<button type="button" data-tool="${op}" data-id="${esc(id)}">${label}</button>`;
  const tabs=[
    ["card","Donor ID","M2 5h20v14H2z M14 10h5m-5 4h4M5 16q3-5 6 0M10 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
    ["plan","Countdown","M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2"],
    ["diary","Health diary","M5 3h15v18H5zM3 8h4m-4 8h4m3-4h6m-3-3v6"],
    ["impact","Impact & thanks","M12 21 3 12C-2 5 6 1 12 7c6-6 14-2 9 5z"],
    ["family","Family circle","M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 21a7 7 0 0 1 14 0M3 7a4 4 0 0 0 2 7l-3 5m19-12a4 4 0 0 1-2 7l3 5"]
  ];
  nav.innerHTML=tabs.map(([key,title,d])=>`<button type="button" aria-expanded="false" aria-controls="toolsBody" data-tab="${key}"><svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${d}"/></svg>${title}</button>`).join("");
  let data,tab="",entries=[],session=0,request=0,diarySeq=0,busy=false;
  const firstReminder=()=>data?.reminders?.find(r=>Date.parse(r.time)>Date.now());
  function tick(){
    if(!data)return;
    const next=firstReminder();
    const mins=next?Math.ceil((Date.parse(next.time)-Date.now())/60000):0;
    const time=mins?`${Math.floor(mins/1440)}d ${Math.floor(mins%1440/60)}h ${mins%60}m`:"No check-in planned";
    $("toolsSummary").textContent=next?"Next check-in · "+time:"";
    if($("toolTime"))$("toolTime").textContent=time;
  }
  setInterval(tick,15000);

  function drawCard(){
    const c=data.card;
    if(!c){
      body.innerHTML='<p>A visible donor profile is needed for a shareable card.</p><a href="index.html#profile">Open my donor profile</a>';
      return;
    }
    body.innerHTML=`<h3>Digital donor ID</h3><p>Anyone with this card can scan your public donor profile${c.phone?", including your shared phone number":""}. Review your profile before sharing.</p>
      <canvas id="memberCard" width="1120" height="660" role="img" aria-label="${esc(c.name)} · ${esc(c.group)} · ${esc(c.city)} · ${data.count} peer-confirmed donations"></canvas>
      <div class="care-actions">${btn("download","Download PNG")}${btn("share","Share card")}<a id="cardLink">View public profile</a></div>`;
    const url=new URL("index.html",location.href);
    url.searchParams.set("donor",c.id);
    $("cardLink").href=url.href;
    const canvas=$("memberCard"),ctx=canvas.getContext("2d");
    if(!ctx||!window.qrcode){
      canvas.hidden=true;
      body.querySelectorAll("button").forEach(b=>b.disabled=true);
      note.textContent="Card generation unavailable. Please reload the page.";
      return;
    }
    const qr=window.qrcode(0,"M");
    qr.addData(url.href);qr.make();
    const bg=ctx.createLinearGradient(0,0,1120,660);
    bg.addColorStop(0,"#600d29");bg.addColorStop(1,"#c21739");
    ctx.fillStyle=bg;ctx.fillRect(0,0,1120,660);
    ctx.strokeStyle="#ffffff28";ctx.lineWidth=2;
    for(let r=240;r<=500;r+=40){ctx.beginPath();ctx.arc(1040,74,r,0,2*Math.PI);ctx.stroke();}
    function write(s,x,y,size,width=650,color="#fff"){
      ctx.fillStyle=color;ctx.font=`bold ${size}px Arial,sans-serif`;
      ctx.fillText(String(s),x,y,width);
    }
    write("♥  Lifeline",60,89,51);
    write("VOLUNTARY DONOR",756,83,26,300);
    write(c.group,60,260,128);
    write(c.name,60,340,50);
    write(c.city,60,393,33,630,"#ffdbe3");
    write("LL-"+c.id.replaceAll("-","").slice(0,12).toUpperCase(),60,478,32);
    write(`${data.count} peer-confirmed donations`,60,531,30);
    write("Community membership only · No medical verification",60,609,26,1000,"#ffdbe3");
    const n=qr.getModuleCount(),cell=Math.floor(350/(n+8)),x=888-Math.floor(n*cell/2),y=320-Math.floor(n*cell/2);
    ctx.fillStyle="white";ctx.fillRect(713,145,350,350);
    ctx.fillStyle="#12101a";
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(qr.isDark(i,j))ctx.fillRect(x+j*cell,y+i*cell,cell,cell);
    write("Scan public profile",754,540,29,290);
  }
  async function exportCard(share){
    const v=session;
    const blob=await new Promise(resolve=>$("memberCard").toBlob(resolve,"image/png"));
    if(v!==session||!blob)return;
    if(share&&navigator.share&&window.File){
      const files=[new File([blob],"Lifeline-ID.png",{type:"image/png"})];
      try{
        if(navigator.canShare?.({files})){await navigator.share({files});return;}
      }catch(e){if(e.name==="AbortError")return;}
    }
    if(v!==session)return;
    const link=document.createElement("a");
    link.download="Lifeline-ID.png";link.href=URL.createObjectURL(blob);link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    if(share)note.textContent="File sharing unavailable here. Attach the downloaded PNG instead.";
  }

  function plan(){
    body.innerHTML=`<h3>Next donation check-in</h3>
      <div class="tool-highlight"><strong id="toolTime"></strong><p>Countdown to your next reminder</p></div>
      <p>Choose when to ask a blood centre about eligibility. This reminder does not determine when you can donate. All times are local.</p>
      <form data-do="reminder"><label>Check-in date and time<input required type="datetime-local" name="val"></label><button>Set reminder</button></form>
      ${(data.reminders||[]).map(r=>`<div class="care-line">${esc(date(r.time))}${btn("cancel","Remove reminder",r.id)}</div>`).join("")}`;
    tick();
  }
  function impact(){
    body.innerHTML=`<h3>My impact</h3><div class="tool-stats">
      <div><b>${data.count}</b>Jointly confirmed requests</div><div><b>${data.people}</b>Distinct requester accounts helped</div><div><b>${data.wall?.length||0}</b>Visible thank-you notes</div></div>
      ${(data.pending||[]).map(p=>`<form data-do="thank" data-id="${p.id}"><label>Thank ${esc(p.name)} · ${esc(p.place)}<textarea name="val" required maxlength="300" placeholder="Write a private thank-you. Leave out medical and contact details."></textarea></label><button>Send thanks</button></form>`).join("")}
      <h3>Private thank-you wall</h3><p>One note per jointly confirmed offer. Only the donor can view their wall.</p>
      ${(data.wall||[]).map(t=>`<div class="care-line"><div><strong>${esc(t.text)}</strong><p>${esc(date(t.time))}</p></div>${btn("hide","Hide note",t.id)}</div>`).join("")||"<p>No notes yet. Both participants must confirm the donation before a recipient can send thanks.</p>"}`;
  }
  function family(){
    const list=data.contacts||[];
    const alias='<label>Your name for this contact<input name="val" required maxlength="40" autocomplete="off"></label>';
    body.innerHTML=`<h3>Family emergency circle</h3>
      <p>Create a one-use code and give it privately to someone you trust. Joining shares only the names you enter with each other. Each person controls phone sharing and alerts separately.</p>
      <form data-do="invite">${alias}<button>Create invitation</button></form>
      <form data-do="join">${alias}<label>Invitation code<input name="extra" required minlength="16" maxlength="16" autocomplete="off"></label><button>Join circle</button></form>
      ${list.map(c=>c.code?`<div class="care-line"><div><code>${esc(c.code)}</code><p>Expires ${esc(date(c.expires))}</p></div>${btn("remove","Revoke invitation",c.id)}</div>`:
      `<article class="tool-contact"><strong>${esc(c.name)}</strong>
      ${c.phone?`<a href="tel:${esc(c.phone)}">Call ${esc(c.phone)}</a>`:""}
      <p>${c.receives?"Accepts your SOS alerts":"Has not opted in to your alerts"} · Your alerts are ${c.alerts?"on":"off"}</p>
      <div class="care-actions">${btn(c.alerts?"mute":"enable",c.alerts?"Mute their SOS":"Receive their SOS",c.id)}${btn("remove","Remove contact",c.id)}</div>
      ${c.ownPhone?`<p>Sharing ${esc(c.ownPhone)}</p>${btn("phone_off","Stop sharing number",c.id)}`:`<form data-do="phone" data-id="${c.id}"><label>Your phone (optional)<input type="tel" name="val" required maxlength="16"></label><button>Share my number</button></form>`}</article>`).join("")}
      <h3>Alert my family</h3><p>Send an existing emergency request to opted-in contacts for support, regardless of their blood group. Contacts already alerted through SOS are skipped.</p>
      ${(data.requests||[]).map(r=>`<div class="care-line">${esc(r.group)} · ${esc(r.place)}${btn("alert","Send family SOS",r.id)}</div>`).join("")||'<a href="requests.html#requestFormSection">Post an emergency request</a>'}`;
  }

  function diaryForm(row={}){
    const field=(key,label,type="number",attr="")=>`<label>${label}<input name="${key}" type="${type}" value="${esc(row[key]??"")}" ${attr}></label>`;
    const current=today();
    body.innerHTML=`<h3>Private health diary</h3><p>Saved to your account. These entries stay off donor cards and family profiles. They do not change your eligibility or impact count.</p>
      <form data-do="entry" data-id="${row.id||""}">
        ${field("recorded","Entry date","date",`required max="${current}"`)}
        ${field("haemoglobin","Haemoglobin (g/dL)","number",'min="0.01" step="0.01"')}
        ${field("weight","Weight (kg)","number",'min="0.01" step="0.01"')}
        ${field("systolic","Systolic (mmHg)","number",'min="1" max="999"')}
        ${field("diastolic","Diastolic (mmHg)","number",'min="1" max="999"')}
        ${field("donated","Last donation","date",`max="${current}"`)}
        ${field("kind","Donation type","text",'maxlength="40" placeholder="e.g. Whole blood"')}
        <label class="wide">Personal notes<textarea name="notes" maxlength="600">${esc(row.notes)}</textarea></label>
        <button>${row.id?"Save changes":"Save entry"}</button>${row.id?btn("clear","Cancel edit"):""}
      </form>
      ${entries.map(e=>`<article class="care-line"><div><strong>${esc(e.recorded)}</strong>
        <p>${[e.haemoglobin&&e.haemoglobin+" g/dL",e.weight&&e.weight+" kg",e.systolic&&e.systolic+"/"+e.diastolic+" mmHg",e.donated&&"Last donation "+e.donated,e.kind].filter(Boolean).map(esc).join(" · ")}</p><p>${esc(e.notes)}</p></div>
        <div class="care-actions">${btn("edit","Edit",e.id)}${btn("delete","Delete",e.id)}</div></article>`).join("")}`;
    if(!row.id)body.querySelector('[name="recorded"]').value=current;
  }
  async function readDiary(){
    const v=++diarySeq;
    body.textContent="Loading private entries…";
    try{
      const {data:rows,error}=await db.from("donor_journal").select("id,recorded,haemoglobin,weight,systolic,diastolic,donated,kind,notes").order("recorded",{ascending:false});
      if(v!==diarySeq)return;
      if(error)throw error;
      entries=rows;diaryForm();
    }catch{if(v===diarySeq)body.textContent="Unable to load diary. Close and reopen to retry.";}
  }
  function open(next){
    tab=next;diarySeq++;entries=[];body.replaceChildren();body.hidden=!tab;
    for(const b of nav.children)b.setAttribute("aria-expanded",String(b.dataset.tab===tab));
    if(tab)({card:drawCard,plan,diary:readDiary,impact,family})[tab]();
  }
  async function load(force=false){
    if(busy)return;
    const v=++request;
    try{
      const result=await db.rpc("donor_tools");
      if(v!==request)return;
      if(result.error||!result.data)throw new Error();
      const changed=JSON.stringify(data)!==JSON.stringify(result.data);
      data=result.data;root.hidden=false;
      if(note.dataset.error){note.textContent="";delete note.dataset.error;}
      tick();
      if(force||(changed&&tab&&tab!=="diary"&&!body.querySelector("form[data-dirty]")))open(tab);
    }catch{
      if(v===request){root.hidden=false;note.dataset.error="true";note.textContent="Donor tools could not refresh. Please retry using Refresh.";}
    }
  }
  async function save(op,id,val,extra,form){
    if(busy)return;
    const warnings={delete:"Delete this private diary entry?",remove:"Remove this contact or invitation?",hide:"Hide this thank-you permanently?",alert:"Send this public emergency request to opted-in family contacts?",phone:"Share your number with this contact? They could keep a copy.",thank:"Send this private thank-you? You can send only one per offer."};
    if(warnings[op]&&!confirm(warnings[op]))return;
    const v=session;
    busy=true;request++;root.inert=true;note.textContent="Saving…";
    try{
      let result;
      if(op==="entry"){
        const entry=Object.fromEntries([...new FormData(form)].map(([k,x])=>[k,x.trim()||null]));
        if(!!entry.systolic!==!!entry.diastolic)throw Error("Enter both blood pressure numbers.");
        if(!entry.notes&&!entry.weight&&!entry.haemoglobin&&!entry.systolic&&!entry.donated)throw Error("Enter a measurement, donation date or note.");
        if(entry.donated>entry.recorded)throw Error("Donation date must be on or before the entry date.");
        const table=db.from("donor_journal");
        result=await (id?table.update(entry).eq("id",id):table.insert(entry)).select("id").single();
      }else if(op==="delete"){
        result=await db.from("donor_journal").delete().eq("id",id).select("id").single();
      }else if(op==="reminder"||op==="cancel"){
        if(op==="reminder"&&!(new Date(val)>Date.now()))throw Error("Choose a future time.");
        result=await db.rpc("care_action",{op:op==="cancel"?"remove":"reminder",item:id||null,val:val?new Date(val).toISOString():null});
      }else{
        if(form&&!val)throw Error("Enter a value before saving.");
        result=await db.rpc("donor_tool_action",{op,item:id||null,val:val||null,extra:extra||null});
      }
      if(v!==session)return;
      if(result.error)throw result.error;
      note.textContent=op==="alert"?`${result.data} new family alerts sent.`:"Saved.";
    }catch(e){
      if(v===session)note.textContent=e.code==="23505"?"Already saved or connected.":e.code==="23514"?"Check your entries.":e.message||"Could not save.";
      return;
    }finally{if(v===session){busy=false;root.inert=false;}}
    if(tab==="diary")await readDiary();
    else await load(true);
    if(v===session)refresh();
  }
  root.addEventListener("click",e=>{
    const b=e.target.closest("button[type=button]");
    if(!b||!data||busy)return;
    const {tab:next,tool:op,id}=b.dataset;
    note.textContent="";
    if(next)return open(next===tab?"":next);
    if(op==="edit"||op==="clear"){diaryForm(entries.find(x=>x.id===id));body.querySelector("input").focus();return;}
    if(op==="download"||op==="share")return exportCard(op==="share");
    if(op)save(op,id);
  });
  body.addEventListener("input",e=>{if(e.target.form)e.target.form.dataset.dirty="yes";});
  body.addEventListener("submit",e=>{
    e.preventDefault();
    const f=e.target;
    save(f.dataset.do,f.dataset.id,f.elements.val?.value.trim(),f.elements.extra?.value.trim(),f);
  });
  return {load,reset(){
    session++;request++;busy=false;data=null;root.inert=false;root.hidden=true;
    $("toolsSummary").textContent="";note.textContent="";open("");
  }};
};
