window.LifelineCommunity = function(db,refresh) {
  const $=id=>document.getElementById(id);
  const root=$("care"), live=$("careLive"), body=$("careBody"), note=$("careMessage");
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const button=(op,id,label,val="")=>`<button type="button" data-op="${op}" data-item="${esc(id)}" data-val="${esc(val)}">${esc(label)}</button>`;
  const date=t=>new Date(t).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  const badge=n=>n>=10?"Community champion":n>=5?"Helping hand":n>=1?"First donation":"New volunteer";
  let data, panel="", busy=false, generation=0, sequence=0;
  // Poll only the private summary between normal dashboard refreshes.
  setInterval(()=>{
    if(!document.hidden && !root.hidden && (data?.sos?.length || data?.offers?.length)) load();
  },10000);

  function showLive() {
    const teams=data.groups||[];
    const html=(data.sos||[]).map(r=>{
      const left=r.units-r.received;
      const status=!left?"All units recorded · mark fulfilled in My requests when ready":r.paused?"Volunteer target reached · alerts paused":r.backup?"Backup search active":"Seeking volunteers";
      const metrics=[["Alerted",r.notified],["Offers",r.offers],["Accepted",r.accepted],["On the way",r.travel],["Both confirmed",r.confirmed]];
      return `<article class="care-progress">
        <div class="care-line"><h2>SOS · ${esc(r.group)} · ${esc(r.hospital)}</h2><strong>${status}</strong></div>
        <p>${r.received} of ${r.units} units received · ${left} remaining</p>
        <progress aria-label="Units received" value="${r.received}" max="${r.units}"></progress>
        <div class="care-numbers">${metrics.map(([key,n])=>`<span><b>${n}</b>${key}</span>`).join("")}</div>
        <p>Only record units actually received. Accepting an offer does not confirm a donation. Progress refreshes every 10 seconds.</p>
        <div class="care-actions">
          ${r.received?button("received",r.id,"− 1 unit",r.received-1):""}
          ${left?button("received",r.id,"+ 1 unit received",r.received+1):""}
          ${left?button("backup",r.id,r.backup?"End backup search":"Find backup donors",r.backup?"off":"on"):""}
          <a href="#myRequestsSection">Manage request</a>
        </div>
        ${teams.length && !r.paused?`<form data-op="share" data-item="${r.id}">
          <label>Invite a group<select name="val">${teams.map(g=>`<option value="${g.id}">${esc(g.title)}</option>`).join("")}</select></label>
          <button>Alert matching members</button></form>`:""}
      </article>`;
    }).join("")+(data.offers||[]).map(o=>`<article class="care-line">
      <strong>${esc(o.group)} · ${esc(o.location)} · ${o.travel?"On the way":"Offer accepted"}</strong>
      <div class="care-actions">${button("travel",o.id,o.travel?"Clear travel status":"I'm on the way",o.travel?"off":"on")}
      ${button("withdraw",o.id,"Withdraw offer")}</div></article>`).join("");
    if(live.dataset.snapshot!==html){
      live.innerHTML=html;
      live.dataset.snapshot=html;
    }
  }

  function drawPanel() {
    body.hidden=!panel;
    for(const b of root.querySelectorAll("[data-panel]")) b.setAttribute("aria-expanded",String(panel===b.dataset.panel));
    if(!panel){body.replaceChildren();return;}
    if(panel==="plan"){
      body.innerHTML=`<h2>Plan your availability</h2>
        <p>Times use this device’s local time. While upcoming windows exist, in-app SOS alerts only arrive inside those windows. Your donor availability and alert switches must also be on. After the last window, normal settings resume.</p>
        <form data-op="available">
          <label>Available from<input type="datetime-local" required name="val"></label>
          <label>Until (up to 24 hours)<input type="datetime-local" required name="extra"></label>
          <button>Add window</button></form>
        <h3>Donation reminder</h3><p>Pick a time for a private inbox reminder to check with a blood centre. This does not confirm eligibility.</p>
        <form data-op="reminder"><label>Remind me on<input type="datetime-local" required name="val"></label><button>Set reminder</button></form>
        <div id="careSlots"></div>`;
    } else if(panel==="groups"){
      body.innerHTML=`<h2>College &amp; community groups</h2>
        <p>Share your group code privately. Members see a count, never a list of members or their blood groups. Group alerts are optional and can come from any city.</p>
        <form data-op="create"><label>New group<input name="val" required minlength="2" maxlength="60" placeholder="College or community name"></label><button>Create group</button></form>
        <form data-op="join"><label>Invitation code<input name="val" required maxlength="12" minlength="12" autocapitalize="characters" placeholder="12-character code"></label><button>Join group</button></form>
        <div id="careTeams"></div>`;
    } else {
      body.innerHTML=`<h2>Community recognition</h2><div id="careAward"></div>`;
    }
    drawLists();
  }

  function drawLists(){
    let target,html;
    if(panel==="plan"){
      target=$("careSlots");
      html=(data.slots||[]).map(s=>`<div class="care-line"><span>${s.kind==="available"?"Available":"Reminder"} · ${esc(date(s.starts))}${s.kind==="available"?" – "+esc(date(s.ends)):""}</span>${button("remove",s.id,"Remove")}</div>`).join("")||"<p>No upcoming windows or reminders.</p>";
    }else if(panel==="groups"){
      target=$("careTeams");
      html=(data.groups||[]).map(g=>`<article class="care-line">
        <div><strong>${esc(g.title)}</strong><p>${g.size} members · Alerts ${g.alerts?"on":"off"}</p>
        ${g.code?`<p>Invite code <code>${esc(g.code)}</code></p>`:""}</div>
        <div class="care-actions">
        ${button("alerts",g.id,g.alerts?"Mute group SOS":"Enable group SOS",g.alerts?"off":"on")}
        ${g.code?button("rotate",g.id,"Replace code")+button("dissolve",g.id,"Close group"):button("leave",g.id,"Leave group")}</div></article>`).join("")||"<p>Create or join your first group above.</p>";
    }else if(panel==="awards"){
      target=$("careAward");
      const n=data.count;
      html=`<div class="care-medal"><strong>★ ${badge(n)}</strong><p>${n} donations confirmed by both participants</p></div>
        <p>Badges unlock at 1, 5 and 10 jointly confirmed requests. Private history entries do not count.</p>
        ${n?button("certificate","","Download certificate"):"Your certificate unlocks after your first joint confirmation."}
        <p>Community recognition only. This is not medical verification.</p>`;
    }
    if(target && target.dataset.snapshot!==html){target.innerHTML=html;target.dataset.snapshot=html;}
  }

  function certificate(){
    const name=Array.from(data.name||"Lifeline volunteer").slice(0,48).join("");
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="850" viewBox="0 0 1200 850">
    <rect width="1200" height="850" fill="#fffaf7"/><rect x="30" y="30" width="1140" height="790" fill="none" stroke="#981934" stroke-width="4"/>
    <g text-anchor="middle" font-family="Georgia,serif" fill="#212334" font-size="30">
    <text x="600" y="140" fill="#981934" font-size="44">♥ Lifeline</text>
    <text x="600" y="245" font-size="62">Certificate of appreciation</text>
    <text x="600" y="330">Presented to</text><text x="600" y="416" font-size="${Math.min(54,1000/Math.max(1,name.length))}" fill="#981934">${esc(name)}</text>
    <text x="600" y="520">${badge(data.count)} · ${data.count} peer-confirmed donations</text>
    <text x="600" y="598">Thank you for supporting your community.</text>
    <text x="600" y="710" font-size="22">Issued ${esc(new Date().toLocaleDateString())} · Self-reported by both participants · No medical verification</text>
    </g></svg>`;
    const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));
    const link=document.createElement("a");
    link.href=url;link.download="Lifeline-appreciation.svg";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }

  async function load(){
    if(busy)return;
    const seq=++sequence;
    try{
      const result=await db.rpc("care_dashboard");
      if(seq!==sequence)return;
      if(result.error||!result.data)throw new Error();
      data=result.data;
      root.hidden=false;
      if(note.dataset.failed){note.textContent="";delete note.dataset.failed;}
      showLive();drawLists();
    }catch{
      if(seq!==sequence)return;
      root.hidden=false;
      note.dataset.failed="true";
      note.textContent="Community tools could not refresh. Displayed details may be out of date. Use Refresh to retry.";
    }
  }

  async function change(op,item,val,extra,form){
    if(busy)return;
    const warnings={withdraw:"Withdraw this offer? Your chat will close and the recipient will be notified.",
      dissolve:"Close this group for all members?",rotate:"Replace the code? Old invitations will stop working.",
      share:"Alert opted-in matching donors in this group about your public SOS?",
      backup:val==="on"?"Search for additional donors and expand the search area now?":null};
    if(warnings[op]&&!confirm(warnings[op]))return;
    busy=true;sequence++;
    const session=generation;
    root.inert=true;note.textContent="Saving…";
    try{
      const {error,data:n}=await db.rpc("care_action",{op,item:item||null,val:val||null,extra:extra||null});
      if(session!==generation)return;
      if(error)throw error;
      form?.reset();
      note.textContent=op==="share"||op==="backup"&&val==="on"?`${n} new matching volunteers alerted.`:
        op==="withdraw"?"Offer withdrawn. The recipient has been notified.":"Saved.";
    }catch(e){
      if(session===generation)note.textContent=e.code==="23505"?"That time is already on your calendar.":e.message||"Could not save. Try again.";
      return;
    }finally{
      if(session===generation){busy=false;root.inert=false;}
    }
    await load();
    if(session===generation)refresh();
  }

  root.addEventListener("click",event=>{
    const b=event.target.closest("button[type=button]");
    if(!b||!data)return;
    const {panel:next,op,item,val}=b.dataset;
    if(next){panel=next===panel?"":next;note.textContent="";drawPanel();return;}
    if(op==="certificate")return certificate();
    if(op)change(op,item,val);
  });
  root.addEventListener("submit",event=>{
    event.preventDefault();
    const form=event.target, {op,item}=form.dataset;
    let val=form.elements.val.value.trim(),extra=null;
    if(op==="reminder"||op==="available"){
      const start=new Date(val),end=new Date(form.elements.extra?.value);
      if(!(start>Date.now())){note.textContent="Choose a future time.";return;}
      if(op==="available"){
        if(!(end>start)||end-start>86400000){note.textContent="Choose an end within 24 hours after the start.";return;}
        extra=end.toISOString();
      }
      val=start.toISOString();
    }
    change(op,item,val,extra,form);
  });
  return {load,reset(){
    sequence++;generation++;data=null;panel="";busy=false;root.hidden=true;root.inert=false;
    live.replaceChildren();delete live.dataset.snapshot;note.textContent="";drawPanel();
  }};
};
