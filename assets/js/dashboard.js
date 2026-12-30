(() => {
  const $ = id => document.getElementById(id);
  const config = window.LIFELINE_SUPABASE_CONFIG;
  if (!config?.url || !config?.anonKey || !window.supabase) {
    $("sync").textContent = "Unable to load your dashboard. Check your connection and try again.";
    $("refresh").onclick=()=>location.reload();
    return;
  }
  const db = window.supabase.createClient(config.url, config.anonKey);
  window.LifelineUI?.connect(db);
  window.bindPush?.(db);
  const esc = text => String(text ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const date = iso => new Date(iso).toLocaleDateString(undefined, {dateStyle:"medium"});
  const row = (title, detail, actions = "") => `<div class="dash-row"><div><strong>${esc(title)}</strong><p>${esc(detail)}</p></div>${actions}</div>`;
  const button = (action, id, text) => `<button class="btn btn-outline btn-small" data-action="${action}" data-id="${esc(id)}">${text}</button>`;
  const updatePeers=window.LifelineUI?.peers?.(db,refresh);
  const community=window.LifelineCommunity?.(db,refresh);
  const donorTools=window.LifelineDonorTools?.(db,refresh);
  const chatButton=o=>o.decision==="accepted"&&o.request_state==="open"
    ? `<button class="btn btn-primary btn-small" data-chat="${esc(o.id)}" data-label="${esc(o.listing)}">Chat</button>` : "";
  const empty = text => `<p class="form-hint">${text}</p>`;
  let user, busy = false, version = 0, snapshot = "";
  const localDay = () => {
    const now = new Date();
    return new Date(now - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  };

  function render([donor, requests, offers, log, notices, history, dispatches, consent], offersAvailable = true) {
    offers = Array.isArray(offers) ? offers : [];
    const outgoing = offers.filter(o => !o.incoming);
    const unread = notices.filter(n => !n.seen).length;
    const open = r => r.status === "open" && Date.parse(r.needed_by || r.created_at) + (r.needed_by ? 0 : 86400000) > Date.now();
    const state = r => !open(r) ? (r.status === "open" ? "expired" : r.status)
      : offers.some(o => o.request_id === r.id && o.decision === "accepted") ? "accepted" : "pending";
    const key = JSON.stringify([donor,requests,offers,log,notices,history,requests.map(state),dispatches,consent,offersAvailable]);
    if (key === snapshot) return;
    $("volunteerTools").hidden=!donor;
    $("rankConsent").checked=!!consent?.length;
    $("rankConsent").disabled=consent==null;
    $("rankConsent").onchange=async event=>{
      const checked=event.target.checked;
      const ok=await save(()=>checked ? db.from("rank_consent").insert({user_id:user.id})
        : db.from("rank_consent").delete().eq("user_id",user.id),"Sharing preference updated.");
      if(!ok) $("rankConsent").checked=!checked;
    };
    $("generateCode").onclick=()=>{
      if(donor&&confirm("Create a QR link to your public donor card, including any phone number you've chosen to display?"))
        window.LifelineUI.showCode(donor.id);
    };
    const stamp=donor?.availability_confirmed_at;
    const lastCheck=stamp ? new Date(stamp).toLocaleString() : "";
    $("availability").classList.toggle("is-available",!!donor?.available);
    $("availability").innerHTML = donor
      ? `<div><strong>${esc(donor.blood_group)} · ${donor.available ? "Available" : "Availability paused"}</strong>
        <p class="form-hint">Pausing stops matching alerts. Your listing remains visible unless hidden by a moderator.</p></div>
        ${donor.available && "availability_confirmed_at" in donor ? '<div class="availability-check"><span>'+(lastCheck?"Last confirmed: "+esc(lastCheck):"Please reconfirm your availability.")+'</span>'+button("confirm-available",donor.id,"Confirm availability")+'</div>' : ""}
        ${button(donor.available ? "pause" : "resume",donor.id,donor.available ? "Pause availability" : "Resume availability")}`
      : '<a class="btn btn-primary btn-small" href="index.html#profile">Register as a donor from your profile</a>';

    const metrics = [
      ["Donations",log.length,"historyTitle","M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13ZM9 15a3 3 0 0 0 3 3"],
      ["Offers made",offersAvailable ? outgoing.length : "—","offersTitle","M12 21 3.5 12C-2 5 7 0 12 6c5-6 14-1 8.5 6Z"],
      ["Open requests",requests.filter(open).length,"myRequestsTitle","M8 5H5v16h14V5h-3M8 3h8v4H8ZM9 12h6m-6 4h4"],
      ["Unread",unread,"inboxTitle","M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20q2 3 4 0"]
    ];
    $("metrics").innerHTML = metrics.map(([label,count,target,path]) =>
      `<a href="#${target}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg><span><strong>${count}</strong>${label}</span></a>`).join("");
    $("owned").innerHTML = requests.map(r => {
      const incoming = offers.filter(o => o.incoming && o.request_id === r.id && o.decision !== "closed");
      const actions = r.status === "open" ? button("fulfilled",r.id,"Mark fulfilled") + button("cancelled",r.id,"Cancel request") : "";
      const delivery=dispatches?.find(d=>d.request_id===r.id);
      const offerProgress = offersAvailable
        ? `${incoming.length} offers · ${incoming.filter(o=>o.decision==="accepted").length} accepted`
        : "Offer status unavailable";
      const progress=open(r) ? `<p class="form-hint">${delivery?esc(delivery.nearby)+" available same-group donors in city · "+(delivery.emails==null?"Email status unknown":esc(delivery.emails)+" emailed ("+esc(delivery.dispatch)+")")+" · ":""}${offerProgress}</p>` : "";
      const mapLink=open(r)&&(r.emergency||Date.parse(r.needed_by)-Date.now()<=7200000)
        ? `<a href="response.html?pin=${encodeURIComponent(r.id)}#map">Manage public hospital pin</a>` : "";
      const matchLink=open(r)
        ? `<a href="smart-match.html?group=${encodeURIComponent(r.blood_group)}&city=${encodeURIComponent(r.city)}">Find potential donors</a>` : "";
      return row(r.blood_group+" · "+r.hospital, state(r)+" · "+r.units+" unit(s)",actions)+progress+mapLink
        + matchLink
        + incoming.map(o => row(o.donor_name+" · "+o.id.slice(0,6),o.decision+" · "+date(o.created_at),
          o.decision === "pending" && open(r) && o.request_state === "open" ?
            button("accepted",o.id,"Accept")+button("rejected",o.id,"Reject") : chatButton(o))).join("");
    }).join("") || empty('You have no requests yet. <a href="requests.html#requestFormSection">Post a blood request</a>');
    $("outgoing").innerHTML = outgoing.map(o => {
      const contact = o.decision === "accepted" && o.request_state === "open"
        ? o.requester_phone
          ? `<a class="btn btn-outline btn-small" href="tel:${esc(o.requester_phone)}">Call requester · ${esc(o.requester_phone)}</a>`
          : '<span class="form-hint">No mobile number was provided.</span>'
        : "";
      return row(o.listing,
        (o.request_state === "open" ? o.decision : "Request "+o.request_state)+" "+date(o.created_at),
        chatButton(o)+contact);
    }).join("")
      || empty(offersAvailable ? 'Offers you make will appear here. <a href="requests.html#listTitle">Browse open requests</a>' : "Offer history is unavailable until the dashboard database update is applied.");
    $("donations").innerHTML = log.map(d => row(d.facility,date(d.donated_on+"T12:00:00"),button("remove",d.id,"Remove"))).join("") || empty("No donations logged yet.");
    $("inboxTitle").textContent = "Notifications ("+unread+")";
    $("markAll").disabled = !unread;
    $("inbox").innerHTML = notices.map(n => row(n.message,date(n.created_at),
      (n.request_id?`<a href="requests.html?request=${encodeURIComponent(n.request_id)}">View request</a>`:"")+
      (n.offer_id?chatButton(offers.find(o=>o.id===n.offer_id)||{}):"")+
      (n.seen ? "" : button("read",n.id,"Mark read")))).join("") || empty("You’re all caught up.");
    $("activity").innerHTML = history.map(h => row(h.title,date(h.created_at))).join("") || empty("No recent activity.");
    snapshot = key;
  }

  async function donorStatus(){
    const read=fields=>db.from("donors").select(fields).eq("user_id",user.id).maybeSingle();
    const result=await read("id,available,blood_group,availability_confirmed_at");
    return result.error?.message?.includes("availability_confirmed_at") ? read("id,available,blood_group") : result;
  }
  async function refresh() {
    if (!user || busy || document.hidden) return;
    const seq = ++version;
    $("donatedOn").max = localDay();
    try {
      const mine = table => db.from(table).select("*").eq("user_id",user.id);
      const results = await Promise.all([
        donorStatus(),
        db.from("blood_requests").select("id,blood_group,hospital,city,status,units,needed_by,created_at").eq("user_id",user.id).order("created_at",{ascending:false}),
        db.rpc("my_offers"),
        mine("donation_log").order("donated_on",{ascending:false}),
        mine("inbox").order("created_at",{ascending:false}),
        mine("activity_history").order("created_at",{ascending:false}).limit(8),
        db.rpc("response_status"),
        db.from("rank_consent").select("user_id").eq("user_id",user.id)
      ]);
      if (seq !== version) return;
      const failure = results.filter((_,index) => ![2,6,7].includes(index)).find(r => r.error);
      if (failure) throw failure.error;
      const offersError = results[2].error;
      if (results[6].error || results[7].error) $("feedback").textContent="Some response tools need the latest database setup.";
      render(results.map(r => r.data),!offersError);
      updatePeers?.(results[1].data||[],results[0].data);
      community?.load();
      donorTools?.load();
      $("workspace").hidden = false;
      $("sync").textContent = offersError
        ? /public\.my_offers.*schema cache|schema cache.*public\.my_offers/i.test(offersError.message || "")
          ? "Dashboard loaded, but offers are unavailable. Run supabase/dashboard.sql in your Supabase SQL Editor, then reload this page."
          : "Dashboard updated, but offer data could not be loaded. "+offersError.message
        : "Updated "+new Date().toLocaleTimeString()+" · Refreshes every 30 seconds";
    } catch (e) {
      if (seq === version) {
        const message = e?.message || String(e);
        $("sync").textContent = /public\.my_offers.*schema cache|schema cache.*public\.my_offers/i.test(message)
          ? "The dashboard database update is missing. Run supabase/dashboard.sql in your Supabase SQL Editor, then reload this page."
          : "Refresh failed. Displayed information may be stale. "+message;
      }
    }
  }

  async function save(operation, message) {
    if (!user || busy) return;
    busy = true;
    version++;
    $("workspace").inert = true;
    $("feedback").textContent = "Saving…";
    try {
      const {error} = await operation();
      if (error) throw error;
      $("feedback").textContent = message;
      window.LifelineUI?.count();
      return true;
    } catch(e) {
      $("feedback").textContent = "Could not save. "+e.message;
      return false;
    } finally {
      busy = false;
      $("workspace").inert = false;
      await refresh();
    }
  }
  $("logForm").onsubmit = async event => {
    event.preventDefault();
    const facility = $("facility").value.trim();
    const donated_on = $("donatedOn").value;
    if (!facility || !donated_on || donated_on > localDay()) return;
    if (await save(() => db.from("donation_log").insert({donated_on,facility}),"Donation logged.")) $("logForm").reset();
  };
  $("workspace").addEventListener("click", event => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const {action,id} = target.dataset;
    const own = table => db.from(table);
    if (action === "confirm-available"){
      save(async()=>{
        const result=await own("donors").update({available:true}).eq("id",id).eq("user_id",user.id).eq("available",true).select("id").single();
        if(!result.error){
          const confirmed=await donorStatus();
          if(!confirmed.data?.availability_confirmed_at){
            return {error:{message:"Availability remains on. Confirmation times need the database update."}};
          }
        }
        return result;
      },"Availability confirmed.");
    }
    if (action === "pause" || action === "resume")
      save(() => own("donors").update({available:action==="resume"}).eq("id",id).eq("user_id",user.id).select("id").single(),"Availability updated.");
    if (action === "accepted") {
      if (!confirm("Accepting this offer shares your saved mobile number with this donor, if provided. Continue?")) return;
      save(() => db.rpc("decide_offer",{p_offer:id,p_decision:action}),"Offer accepted. The donor can now view your saved mobile number, if provided.");
    }
    if (action === "rejected")
      save(() => db.rpc("decide_offer",{p_offer:id,p_decision:action}),"Offer rejected.");
    if (["fulfilled","cancelled"].includes(action) && confirm("Mark this request "+action+" and close its offers?"))
      save(() => own("blood_requests").update({status:action}).eq("id",id).eq("user_id",user.id).eq("status","open").select("id").single(),"Request "+action+".");
    if (action === "remove" && confirm("Remove this donation from your private history?"))
      save(() => own("donation_log").delete().eq("id",id).select("id").single(),"Donation removed.");
    if (action === "read") save(() => own("inbox").update({seen:true}).eq("id",id),"Marked read.");
  });
  $("markAll").onclick = () => save(() => db.from("inbox").update({seen:true}).eq("user_id",user.id).eq("seen",false),"Notifications read.");
  $("refresh").onclick = refresh;
  db.auth.onAuthStateChange((event, session) => {
    if (event !== "INITIAL_SESSION" && session?.user?.id === user?.id) return;
    version++;
    $("workspace").hidden = true;
    community?.reset();
    donorTools?.reset();
    if($("profileCode").open)$("profileCode").close();
    $("profileCode").querySelector(".code-image").replaceChildren();
    $("profileCode").querySelector("a").removeAttribute("href");
    $("generateCode").onclick=null;
    for (const id of ["availability","metrics","owned","outgoing","inbox","donations","activity","inboxTitle"]) {
      $(id).replaceChildren();
    }
    snapshot = "";
    user = session?.user;
    $("adminLink").hidden = user?.app_metadata?.role !== "moderator";
    $("logForm").reset();
    $("feedback").textContent = "";
    $("guestDashboard").hidden = !!user;
    $("refresh").hidden = !user;
    $("sync").textContent = user ? "Loading your account…" : "";
    if (user) setTimeout(refresh,0);
  });
  setInterval(refresh,30000);
  document.addEventListener("visibilitychange",refresh);
})();
