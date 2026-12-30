(() => {
  const $=id=>document.getElementById(id);
  const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
  const ui=window.LifelineUI;
  ui.invite=async(db,donor)=>{
    const dialog=document.createElement("dialog");
    dialog.className="report-dialog";
    dialog.innerHTML=`<h2>Invite a donor</h2><p>Choose an open request. The donor gets an inbox alert with a link to your public listing. You decide whether to accept an offer.</p>
    <select aria-label="My open request"></select><p role="status">Loading…</p>
    <button class="btn btn-primary" disabled>Send invitation</button> <button class="btn btn-outline">Close</button>`;
    document.body.append(dialog);
    dialog.onclose=()=>dialog.remove();
    const select=dialog.querySelector("select"),note=dialog.querySelector("[role=status]");
    const [send,close]=dialog.querySelectorAll("button");
    close.onclick=()=>dialog.close();
    dialog.showModal();
    try {
      const {data:{session}}=await db.auth.getSession();
      if(!session){note.innerHTML='<a href="index.html#login">Sign in to invite a donor</a>';return;}
      const {data,error}=await db.from("blood_requests").select("id,hospital,blood_group,city,needed_by,created_at")
        .eq("user_id",session.user.id).eq("status","open");
      if(error)throw error;
      for(const r of data){
        if((r.needed_by?Date.parse(r.needed_by):Date.parse(r.created_at)+86400000)>Date.now())
          select.add(new Option(r.blood_group+" · "+r.hospital+", "+r.city,r.id));
      }
      if(!select.length){note.innerHTML='<a href="requests.html#requestFormSection">Create an open request first</a>';return;}
      send.disabled=false;note.textContent="";
      send.onclick=async()=>{
        send.disabled=true;
        try{
          const {error}=await db.rpc("invite_donor",{p_request:select.value,p_donor:donor});
          if(error)throw error;
          note.textContent="Invitation saved in the donor’s inbox.";
          select.disabled=true;
        }catch(e){note.textContent=e.message;send.disabled=false;}
      };
    }catch(e){note.textContent=e.message;}
  };

  ui.peers=(db,refresh)=>{
    const panel=$("peerPanel"),chat=$("peerChat"),messages=$("messages"),input=$("chatBody"),form=$("chatForm");
    let user,thread,timer,seq=0,busy=false;
    const note=text=>$("chatNote").textContent=text;
    const call=async(name,args)=>{
      const {data,error}=await db.rpc(name,args);
      if(error)throw error;
      return data;
    };
    async function exchange(action="read",body=null){
      if(!thread||busy||document.hidden)return;
      const id=thread,token=++seq;
      busy=true;
      form.querySelector("button").disabled=true;
      try{
        const result=await call("peer_chat",{p_offer:id,p_action:action,p_body:body});
        if(token!==seq||thread!==id)return;
        if(action==="block"){chat.close();refresh();return;}
        if(action==="send")input.value="";
        const atBottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<45;
        const rows=result.messages.map(m=>{
          const row=make("article","");
          row.className=m.mine?"mine":"theirs";
          row.append(make("p",m.body),make("small",(m.mine?"You":"Peer")+" · "+new Date(m.sent_at).toLocaleTimeString()+(m.mine&&m.read_at?" · Read":"")));
          return row;
        });
        messages.replaceChildren(...rows);
        if(!rows.length)messages.textContent="Start coordinating here. Only you and your peer can access this chat.";
        if(atBottom||action==="send")messages.scrollTop=messages.scrollHeight;
        $("confirmPeer").disabled=result.mine;
        $("confirmPeer").textContent=result.both?"Both confirmed":result.mine?"Waiting for peer":"Confirm donation";
        if(action==="report")note("Reported for moderator review.");
        if(action==="confirm")note("Your confirmation was recorded.");
        ui.count();
      }catch(e){
        if(token!==seq)return;
        note(e.message);
        if(/closed|unavailable/i.test(e.message)){
          clearInterval(timer);thread=null;messages.replaceChildren();input.value="";
        }
      }finally{if(token===seq){busy=false;form.querySelector("button").disabled=!thread;}}
    }
    function clear(){
      clearInterval(timer);seq++;thread=null;busy=false;
      messages.replaceChildren();form.reset();note("");
    }
    chat.onclose=()=>{clear();refresh();};
    panel.closest("#workspace").addEventListener("click",event=>{
      const b=event.target.closest("[data-chat]");
      if(!b)return;
      clear();thread=b.dataset.chat;
      $("chatTitle").textContent=b.dataset.label;
      $("confirmPeer").disabled=true;
      chat.showModal();
      exchange();
      timer=setInterval(()=>exchange(),5000);
    });
    form.onsubmit=e=>{e.preventDefault();if(input.value.trim())exchange("send",input.value.trim());};
    $("confirmPeer").onclick=()=>{if(confirm("Confirm that the donation actually took place? This is a personal statement, not medical verification."))exchange("confirm");};
    $("blockPeer").onclick=()=>{if(confirm("Block this person and close all your active conversations and offers with them?"))exchange("block");};
    $("reportPeer").onclick=()=>{const reason=prompt("Describe the problem without sharing health information. This goes to moderators.");if(reason?.trim())exchange("report",reason.trim());};
    $("shareNumber").onclick=()=>{
      const phone=prompt("Optional. Enter a number to share with this peer in the chat.");
      if(!phone)return;
      if(!/^\+?[0-9 ().-]{7,25}$/.test(phone)||!(/^\d{7,15}$/).test(phone.replace(/\D/g,"")))return note("Check your phone number.");
      if(confirm("Send "+phone+" to this peer? They may keep a copy."))exchange("send","You can reach me at "+phone);
    };
    window.addEventListener("lifeline-inbox",()=>{if(thread)exchange();refresh();});
    $("sosOpt").onchange=async e=>{
      const el=e.target,checked=el.checked;
      el.disabled=true;
      try{
        const q=db.from("sos_preferences");
        const {error}=await (checked?q.insert({user_id:user.id}):q.delete().eq("user_id",user.id));
        if(error)throw error;
        $("feedback").textContent=checked?"In-app SOS alerts enabled.":"In-app SOS alerts paused.";
      }catch(e){el.checked=!checked;$("feedback").textContent=e.message;}
      finally{el.disabled=false;}
    };
    db.auth.onAuthStateChange((event,session)=>{
      if(event!=="INITIAL_SESSION"&&session?.user?.id===user?.id)return;
      clear();if(chat.open)chat.close();
      user=session?.user;
      $("sosOpt").checked=false;
      $("peerTotals").textContent="";
      $("sosTimeline").replaceChildren();
    });
    return async (requests,donor)=>{
      if(!user)return;
      const id=user.id;
      try{
        const [summary,prefs,stages]=await Promise.all([call("peer_summary"),db.from("sos_preferences").select("user_id").eq("user_id",id),call("sos_progress")]);
        if(user?.id!==id)return;
        if(prefs.error)throw prefs.error;
        $("peerTotals").textContent=summary.available+" available donor profiles across all areas · "+summary.confirmed+" donations confirmed by both people";
        $("sosOptWrap").hidden=!donor;
        $("sosOpt").checked=!!prefs.data.length;
        $("sosTimeline").replaceChildren();
        for(const stage of stages){
          const r=requests.find(x=>x.id===stage.request_id);
          if(!r)continue;
          const line=make("div","");
          line.className="sos-stage";
          line.append(make("strong",r.blood_group+" · "+r.hospital),make("p",stage.paused?"SOS alerts paused · review your progress above":`Stage ${stage.stage} of 3 · same city or within ${[5,15,30][stage.stage-1]} km of a public pin`),make("small",stage.notified+" in-app alerts sent"));
          $("sosTimeline").append(line);
          if(!stage.paused)call("advance_sos",{p_request:r.id}).then(n=>{if(n)refresh();}).catch(e=>{$("feedback").textContent=e.message;});
        }
      }catch(e){$("peerTotals").textContent="Peer features unavailable. Apply the peer database migration. "+e.message;}
    };
  };
})();
