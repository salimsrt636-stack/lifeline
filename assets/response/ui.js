(() => {
  const root=document.documentElement;
  try{root.dataset.theme=localStorage.getItem("lifeline-theme")||"light";}catch{}
  let client,sequence=0,account={};
  let signedIn=false,syncMenuAuth=()=>{};
  function updateAccount(session){
    signedIn=Boolean(session?.user);
    const logout=document.getElementById("settingsLogout");
    if(logout)logout.hidden=!session;
    const login=document.getElementById("settingsLogin");
    if(login)login.hidden=!!session;
    syncMenuAuth();
  }
  const count = async () => {
    const badge=document.getElementById("unreadBadge");
    if(!client||!badge||document.hidden)return;
    const current=++sequence;
    try{
      const {data:{session}}=await client.auth.getSession();
      if(current!==sequence)return;
      updateAccount(session);
      if(!session){badge.hidden=true;return;}
      const result=await client.from("inbox").select("id",{count:"exact",head:true})
        .eq("user_id",session.user.id).eq("seen",false);
      if(current!==sequence)return;
      badge.hidden=!result.count;
      badge.textContent=result.count||"";
    }catch{badge.hidden=true;}
  };
  window.LifelineUI={
    availability(days){
      if(!Number.isInteger(days)||days<0)return "";
      if(days===0)return "Confirmed in the last 24 hours";
      if(days>=7)return "Not reconfirmed this week";
      return days===1?"Confirmed 1 day ago":"Confirmed "+days+" days ago";
    },
    connect(db,actions={}){
      account=actions;
      if(!db||client)return;
      client=db;
      let channel,uid=null;
      db.auth.onAuthStateChange((event,session)=>{
        updateAccount(session);
        const id=session?.user.id;
        if(uid===id)return;
        uid=id;
        window.dispatchEvent(new CustomEvent("lifeline-session",{detail:id||null}));
        if(channel)db.removeChannel(channel);
        channel=null;
        if(id&&db.channel){
          channel=db.channel("personal-inbox-"+id).on("postgres_changes",{
            event:"INSERT",schema:"public",table:"inbox",filter:"user_id=eq."+id
          },()=>{
            if(uid!==id)return;
            count();
            window.dispatchEvent(new Event("lifeline-inbox"));
          }).subscribe();
        }
        setTimeout(count,0);
      });
      setInterval(count,30000);
      document.addEventListener("visibilitychange",count);
    },
    count,
    showCode(id){
      const dialog=document.getElementById("profileCode");
      if(!window.qrcode||!dialog)return;
      const url=new URL("index.html",location.href);
      url.searchParams.set("donor",id);
      const qr=qrcode(0,"M");
      qr.addData(url.href);
      qr.make();
      dialog.querySelector(".code-image").innerHTML=qr.createSvgTag(5,20);
      dialog.querySelector("a").href=url.href;
      dialog.showModal();
    }
  };
  const gearIcon = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M10.45 2 13.55 2 14.05 4.5 15.85 5.24 17.98 3.83 20.17 6.02 18.75 8.15 19.5 9.94 22 10.45 22 13.55 19.5 14.05 18.76 15.85 20.17 17.98 17.98 20.17 15.85 18.75 14.06 19.5 13.55 22 10.45 22 9.95 19.5 8.15 18.76 6.02 20.17 3.83 17.98 5.25 15.85 4.5 14.06 2 13.55 2 10.45 4.5 9.95 5.24 8.15 3.83 6.02 6.02 3.83 8.15 5.25 9.94 4.5Z"/><circle cx="12" cy="12" r="3.2"/></svg>`;
  const navigationIcons={
    "index.html":"M3 10 12 3l9 7v10H15v-7H9v7H3Z",
    "#find-donors":"M15 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-1 4 7 7M9 7v6m-3-3h6",
    "smart-match.html":"M10 3c0 5-2 8-7 9 5 1 7 4 7 9 1-5 3-8 8-9-5-1-7-4-8-9ZM19 2v6m-3-3h6m-3 11v5m-2.5-2.5h5",
    "requests.html":"M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0C19 10 14 6 12 2ZM9 15a3 3 0 0 0 3 3",
    "nearby.html":"M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM9 10h6m-3-3v6",
    "#faq":"M12 18h.01M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m10-1a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
    "#contact":"M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM7 9h10M7 13h6",
    "dashboard.html":"M3 3h7v10H3ZM14 3h7v6h-7ZM3 17h7v4H3ZM14 13h7v8h-7Z",
    "#profile":"M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 21a7 7 0 0 1 14 0",
    "moderation.html":"M12 2 4 5v6c0 5 3 8 8 11 5-3 8-6 8-11V5ZM8 12l3 3 5-6",
    navLogin:"M14 3h6v18h-6M3 12h12m-5-5 5 5-5 5",
    navSignup:"M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21a7 7 0 0 1 14 0m3-14v6m-3-3h6"
  };
  function decorateNavigation(header){
    for(const item of header.querySelectorAll("a:not(.brand), #navLogin, #navSignup")){
      const key=item.hash || item.getAttribute("href") || item.id;
      const path=navigationIcons[key];
      if(path && !item.querySelector("svg")){
        item.insertAdjacentHTML("afterbegin",`<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`);
      }
      if(item.querySelector("svg"))item.classList.add("nav-item-icon");
    }
  }
  const siteMenuLinks=[
    ["index.html","Home","M3 10 12 3l9 7v10H15v-7H9v7H3Z"],
    ["index.html#find-donors","Find Donors","M15 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-1 4 7 7"],
    ["index.html#faq","FAQs","M12 18h.01M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m10-1a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z"],
    ["smart-match.html","Smart match","M10 3c0 5-2 8-7 9 5 1 7 4 7 9 1-5 3-8 8-9-5-1-7-4-8-9Z"],
    ["requests.html","Blood Requests","M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0C19 10 14 6 12 2Z"],
    ["nearby.html","Nearby hospitals","M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"],
    ["response.html","Emergency tools","M2 12h5l3-9 4 18 3-9h5"],
    ["index.html#contact","Contact us","M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z"],
    ["dashboard.html","Dashboard","M3 3h7v10H3ZM14 3h7v6h-7ZM3 17h7v4H3ZM14 13h7v8h-7Z"],
    ["index.html#profile","My profile","M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 21a7 7 0 0 1 14 0"]
  ];
  function isCurrentMenuLink(href){
    const target=new URL(href,location.href);
    if(target.pathname!==location.pathname)return false;
    if(target.hash)return target.hash===location.hash;
    return !location.hash||location.hash==="#home";
  }
  function setupSiteMenu(header){
    const container=header.querySelector(".container")||header;
    let trigger=header.querySelector(".menu-toggle");
    if(!trigger){
      trigger=document.createElement("button");
      trigger.type="button";
      trigger.className="menu-toggle";
      trigger.innerHTML='<span aria-hidden="true">☰</span>';
      const brand=container.querySelector(".brand");
      if(brand)brand.insertAdjacentElement("afterend",trigger);
      else container.insertAdjacentElement("afterbegin",trigger);
    }
    trigger.classList.add("site-menu-trigger");
    trigger.setAttribute("aria-label","Open site menu");
    trigger.setAttribute("aria-controls","siteMenu");
    trigger.setAttribute("aria-expanded","false");
    const links=siteMenuLinks.map(([href,label,path])=>{
      const current=isCurrentMenuLink(href);
      return `<a href="${href}"${current?' aria-current="page"':''}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg><span>${label}</span></a>`;
    }).join("");
    const authActions=document.getElementById("navLogin")
      ?`<div class="site-menu-actions"><button type="button" data-site-auth="login">Log in</button><button type="button" data-site-auth="signup">Join Lifeline</button></div>`
      :`<div class="site-menu-actions"><a href="index.html#login" data-site-auth="login">Log in</a><a href="index.html#join" data-site-auth="signup">Join Lifeline</a></div>`;
    document.body.insertAdjacentHTML("beforeend",`<dialog class="site-menu" id="siteMenu" aria-labelledby="siteMenuTitle">
      <div class="site-menu-head"><a class="brand" href="index.html"><span class="brand-mark">♥</span><span id="siteMenuTitle">Lifeline<span class="brand-dot">.</span></span></a><button type="button" class="site-menu-close" aria-label="Close site menu">×</button></div>
      <div class="site-menu-nav" role="navigation" aria-label="Main navigation">${links}</div>${authActions}
    </dialog>`);
    const menu=document.getElementById("siteMenu");
    syncMenuAuth=()=>{
      menu.querySelectorAll("[data-site-auth]").forEach(button=>{
        const source=document.getElementById(button.dataset.siteAuth==="login"?"navLogin":"navSignup");
        button.hidden=source?source.classList.contains("hidden"):signedIn;
      });
    };
    window.LifelineUI.syncMenuAuth=syncMenuAuth;
    syncMenuAuth();
    trigger.addEventListener("click",()=>{menu.showModal();trigger.setAttribute("aria-expanded","true");});
    menu.addEventListener("close",()=>trigger.setAttribute("aria-expanded","false"));
    menu.addEventListener("click",event=>{
      if(event.target===menu&&event.clientX>menu.getBoundingClientRect().right)menu.close();
    });
    menu.querySelector(".site-menu-close").addEventListener("click",()=>menu.close());
    menu.querySelectorAll("a").forEach(link=>link.addEventListener("click",()=>menu.close()));
    menu.querySelectorAll("[data-site-auth]").forEach(button=>button.addEventListener("click",()=>{
      menu.close();
      document.getElementById(button.dataset.siteAuth==="login"?"navLogin":"navSignup")?.click();
    }));
  }
  document.addEventListener("DOMContentLoaded",()=>{
    const header=document.querySelector("header");
    if(!header||document.getElementById("settingsTrigger"))return;
    decorateNavigation(header);
    setupSiteMenu(header);
    (header.querySelector(".container")||header).insertAdjacentHTML("beforeend",`<div class="quick-tools" role="group" aria-label="Site controls">
      <a href="dashboard.html#inboxTitle" aria-label="Notifications" class="bell"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zM10 20q2 3 4 0"/></svg><b id="unreadBadge" hidden></b></a>
      <button class="settings-trigger" id="settingsTrigger" type="button" aria-label="Open settings" aria-haspopup="dialog" aria-controls="settingsDialog" title="Settings">${gearIcon}<span class="settings-trigger-label">Settings</span></button>
    </div>`);
    document.body.insertAdjacentHTML("beforeend",`<a class="quick-sos" href="response.html#sos" aria-label="Start emergency blood request">SOS</a>
      <nav class="mobile-dock" aria-label="Mobile navigation">
        <a href="index.html"><span class="dock-icon"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 10 9-7 9 7v10h-6v-7H9v7H3z"/></svg></span><span>Home</span></a>
        <a href="smart-match.html"><span class="dock-icon"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="8"/></svg></span><span>Match</span></a>
        <a href="response.html#sos"><span class="dock-icon"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 12h5l3-9 4 18 3-9h5"/></svg></span><span>SOS</span></a>
        <a href="response.html#map"><span class="dock-icon"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span><span>Map</span></a>
        <a href="dashboard.html"><span class="dock-icon"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/></svg></span><span>Me</span></a>
      </nav>
      <dialog id="settingsDialog" class="settings-dialog" aria-labelledby="settingsTitle">
        <div class="settings-content">
          <div class="settings-top"><h2 id="settingsTitle">Settings</h2><button class="settings-close" id="closeSettings" type="button" aria-label="Close settings">×</button></div>
          <h3 class="settings-section-title">Account</h3>
          <a class="account-trigger" href="index.html?openSettings=1#profile" aria-label="Open account profile" title="My account"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/></svg><strong>Profile</strong><span class="settings-arrow" aria-hidden="true">→</span></a>
          <a class="settings-option settings-navigation-option" href="index.html?openSettings=1#email-preferences">
            <span class="settings-row-icon" aria-hidden="true">♥</span><span class="settings-option-copy"><strong>Donor profile &amp; privacy</strong><small>Manage availability, contact sharing, and donor alerts.</small></span><span class="settings-arrow" aria-hidden="true">→</span>
          </a>
          <h3 class="settings-section-title" id="appearanceTitle">Appearance</h3>
          <div class="theme-choices" role="group" aria-labelledby="appearanceTitle">
            <button type="button" data-choice="light"><span aria-hidden="true">☀</span> Light</button>
            <button type="button" data-choice="dark"><span aria-hidden="true">☾</span> Dark</button>
          </div>
          <p class="settings-footnote">Your appearance choice is saved in this browser.</p>
          <details class="settings-help">
            <summary>Help &amp; support</summary>
            <a href="index.html#how-it-works">How Lifeline works</a>
            <a href="requests.html#my-requests">Manage my blood requests</a>
            <a href="index.html#contact">Contact us</a>
          </details>
          <a id="settingsLogin" class="btn btn-primary btn-small" href="index.html#login">Log in</a>
          <button id="settingsLogout" class="btn btn-outline btn-small" type="button" hidden>Log out</button>
          <p id="logoutError" role="alert" hidden>Could not log out. Please try again.</p>
        </div>
      </dialog>`);
    const settingsDialog=document.getElementById("settingsDialog");
    const choices=settingsDialog.querySelectorAll("[data-choice]");
    function theme(){
      choices.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.choice===(root.dataset.theme||"light"))));
    }
    choices.forEach(button=>button.onclick=()=>{
      root.dataset.theme=button.dataset.choice;
      try{localStorage.setItem("lifeline-theme",root.dataset.theme);}catch{}
      theme();
    });
    settingsDialog.querySelector(".account-trigger").onclick=event=>{
      if(!account.openProfile)return;
      event.preventDefault();
      settingsDialog.close();
      account.openProfile();
    };
    document.getElementById("settingsLogin").onclick=event=>{
      const login=document.getElementById("navLogin");
      if(!login)return;
      event.preventDefault();
      settingsDialog.close();
      login.click();
    };
    const logout=document.getElementById("settingsLogout");
    logout.onclick=async()=>{
      const errorText=document.getElementById("logoutError");
      errorText.hidden=true;
      logout.disabled=true;
      try{
        if(account.signOut){
          settingsDialog.close();
          await account.signOut();
        }else{
          const {error}=await client.auth.signOut();
          if(error)throw error;
          location.replace("index.html");
        }
      }catch{errorText.hidden=false;}
      finally{logout.disabled=false;}
    };
    document.getElementById("settingsTrigger").onclick=()=>{
      header.querySelector("nav.open")?.classList.remove("open");
      header.querySelector(".menu-toggle")?.setAttribute("aria-expanded","false");
      settingsDialog.showModal();
    };
    document.getElementById("closeSettings").onclick=()=>settingsDialog.close();
    settingsDialog.addEventListener("click",event=>{
      if(event.target===settingsDialog)settingsDialog.close();
    });
    theme();
    count();
    document.querySelectorAll(".empty-state,.match-summary,#sync,#centreStatus").forEach(el=>{
      function update(){el.classList.toggle("skeleton",/^(Loading|Finding|Checking)/.test(el.textContent.trim()));}
      new MutationObserver(update).observe(el,{childList:true,subtree:true,characterData:true});
      update();
    });
    document.querySelectorAll(".stats-grid strong,.dash-metrics,.indicators").forEach(el=>{
      new MutationObserver(()=>{
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&el.animate)
          el.animate([{opacity:.4,transform:"translateY(5px)"},{opacity:1,transform:"translateY(0)"}],{duration:350});
      }).observe(el,{childList:true,subtree:true});
    });
  });
})();
