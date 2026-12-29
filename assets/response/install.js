(() => {
  let installEvent,registration;
  window.addEventListener("beforeinstallprompt",event=>{
    event.preventDefault();installEvent=event;
  });
  if("serviceWorker" in navigator && window.isSecureContext){
    registration=navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready)
      .catch(error=>{console.warn("Install unavailable",error.message);return null;});
  }
  document.addEventListener("DOMContentLoaded",()=>{
    const tools=document.querySelector(".settings-content");
    const install=document.createElement("button");
    install.className="btn btn-outline btn-small";install.textContent="Install Lifeline";
    const instructions=document.createElement("p");
    instructions.className="form-hint";
    tools?.append(install,instructions);
    install.onclick=async()=>{
      if(installEvent){
        const prompt=installEvent;installEvent=null;
        await prompt.prompt();
      }else instructions.textContent="Use your browser menu and choose Install app or Add to Home Screen. On iPhone, open Safari and use Share → Add to Home Screen. Installation requires HTTPS or localhost.";
    };
    if(window.matchMedia("(display-mode: standalone)").matches||navigator.standalone)install.hidden=true;
    const network=document.createElement("p");
    network.className="network-note";network.setAttribute("role","status");
    document.body.prepend(network);
    function online(){network.hidden=navigator.onLine;network.textContent="Offline · Updates paused. Check your connection before sending.";}
    window.addEventListener("online",online);window.addEventListener("offline",online);online();
  });
  const config=window.LIFELINE_SUPABASE_CONFIG;
  const read=name=>{try{return localStorage.getItem("lifeline-"+name);}catch{return null;}};
  const store=(name,value)=>{try{if(value)localStorage.setItem("lifeline-"+name,value);else localStorage.removeItem("lifeline-"+name);}catch{}};
  let member;
  window.addEventListener("lifeline-session",event=>{
    member=event.detail;
    if(!member){
      store("alerts",null);
      registration?.then(async worker=>{
        const device=await worker?.pushManager?.getSubscription();
        if(!member && device)await device.unsubscribe();
      }).catch(()=>{});
    }
  });
  window.addEventListener("lifeline-inbox",async()=>{
    if(!member || read("alerts")!==member || window.Notification?.permission!=="granted")return;
    const worker=await registration;
    if(!worker)return;
    try{
      if(await worker.pushManager?.getSubscription())return;
      await worker.showNotification("Lifeline",{body:"A community update is waiting in your dashboard.",tag:"lifeline-inbox",icon:"assets/response/icon-192.png"});
    }catch{ /* The inbox and badge remain available. */ }
  });
  async function publicKey(){
    if(config?.pushPublicKey)return config.pushPublicKey;
    if(!config?.url)return "";
    try{
      const response=await fetch(config.url+"/functions/v1/push-inbox",{cache:"no-store",signal:window.AbortSignal?.timeout?.(6000)});
      return response.ok?(await response.json()).publicKey:"";
    }catch{return "";}
  }
  window.bindPush=async db=>{
    const button=document.getElementById("pushOpt"),note=document.getElementById("pushNote");
    if(!button)return;
    button.disabled=true;
    const worker=await registration;
    if(!worker||!window.Notification){
      note.textContent="Use a supported browser over HTTPS. On iPhone, add Lifeline to the Home Screen and open it there.";
      return;
    }
    const key=worker.pushManager?await publicKey():"";
    let device=null;
    try{device=await worker.pushManager?.getSubscription();}catch{}
    const render=()=>{
      const enabled=device || (member && read("alerts")===member);
      button.textContent=enabled?"Disable device alerts":(key?"Enable device alerts":"Enable alerts while open");
      note.textContent=device?"Device alerts enabled. Notifications hide personal details.":key?"Enable alerts to receive inbox updates when the app is closed.":"Alerts work while Lifeline is open. Background delivery is not configured.";
      button.disabled=false;
    };
    render();
    window.addEventListener("lifeline-session",()=>{if(!member)device=null;render();});
    button.onclick=async()=>{
      if(!member)return;
      const owner=member;
      button.disabled=true;
      let pending;
      try{
        if(device || read("alerts")===owner){
          if(device){
            const {error}=await db.rpc("manage_device",{p_device:device.toJSON(),p_enable:false});
            if(error)throw error;
            await device.unsubscribe();
            device=null;
          }
          store("alerts",null);
        }else{
          if(await Notification.requestPermission()!=="granted")throw Error("Allow notifications in your browser settings to enable alerts.");
          if(owner!==member)return;
          if(key){
            const encoded=key.replace(/-/g,"+").replace(/_/g,"/");
            const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
            pending=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
            if(owner!==member)throw Error("Sign in again to enable notifications.");
            const {error}=await db.rpc("manage_device",{p_device:pending.toJSON(),p_enable:true});
            if(error||owner!==member)throw error||Error("Account changed.");
            device=pending;
          }else store("alerts",owner);
        }
        render();
      }catch(e){
        if(pending)await pending.unsubscribe().catch(()=>{});
        note.textContent=e.message||"Could not update device alerts.";
      }finally{button.disabled=false;}
    };
  };
})();
