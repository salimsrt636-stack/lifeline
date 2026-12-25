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
  window.bindPush=async db=>{
    const button=document.getElementById("pushOpt"),note=document.getElementById("pushNote");
    const key=window.LIFELINE_SUPABASE_CONFIG?.pushPublicKey;
    const worker=await registration;
    if(!button)return;
    if(!worker?.pushManager||!window.Notification||!key){
      button.disabled=true;
      note.textContent=key?"Device alerts need a supported installed browser or app.":"Device alerts are not configured. In-app notifications are still available.";
      return;
    }
    let device=await worker.pushManager.getSubscription();
    const render=()=>button.textContent=device?"Disable device alerts":"Enable device alerts";
    render();
    db.auth.onAuthStateChange(event=>{
      if(event==="SIGNED_OUT"&&device){
        device.unsubscribe().catch(()=>{});device=null;render();
      }
    });
    button.onclick=async()=>{
      button.disabled=true;
      const enable=!device;
      try{
        if(enable){
          if(await Notification.requestPermission()!=="granted")throw Error("Notifications were not allowed.");
          const encoded=key.replace(/-/g,"+").replace(/_/g,"/");
          const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
          device=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        }
        const {error}=await db.rpc("manage_device",{p_device:device.toJSON(),p_enable:enable});
        if(error)throw error;
        if(!enable){await device.unsubscribe();device=null;}
        note.textContent=enable?"Device alerts enabled. Notifications hide personal details.":"Device alerts disabled.";
      }catch(e){
        if(enable&&device){await device.unsubscribe().catch(()=>{});device=null;}
        note.textContent=e.message;
      }finally{button.disabled=false;render();}
    };
  };
})();
