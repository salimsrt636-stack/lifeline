/* Lifeline — Supabase-backed app.
   Never put a service_role key in browser code. */
const config = window.LIFELINE_SUPABASE_CONFIG;
const hasSupabaseConfig = Boolean(config?.url && config?.anonKey && window.supabase);
// Supabase consumes the callback fragment while initializing the session.
const recoveryProblem = (() => {
  const params = new URLSearchParams(location.hash.slice(1));
  return location.hash === "#reset-password" || params.get("error_code")==="otp_expired" ||
    (params.has("error") && params.get("type")==="recovery");
})();
const sb = hasSupabaseConfig ? window.supabase.createClient(config.url, config.anonKey) : null;

const $ = (id) => document.getElementById(id);
let currentUser = null;
let currentProfile = null;
let profileLoadError = null;
let donors = [];
let requests = [];
let userCoords = null;
let authMode = "signup";
let profileTab = "personal";
let pendingReport = null;
let selectedAvatarFile = null;
let avatarPreviewUrl = null;
const AVATARS = {
  "person-1": "🧑🏽",
  "person-2": "👩🏻",
  "person-3": "🧔🏾",
  "person-4": "👩🏽",
  "person-5": "🧑🏻",
  "person-6": "👨🏽"
};
function escapeHtml(value="") { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function avatarUrl(path) {
  return path ? sb.storage.from("donor-avatars").getPublicUrl(path).data.publicUrl : "";
}
function avatarMarkup(donor) {
  const avatar = AVATARS[donor.avatar_key] || AVATARS["person-1"];
  const image = donor.avatar_path
    ? `<img src="${escapeHtml(avatarUrl(donor.avatar_path))}" alt="" onerror="this.hidden=true">`
    : "";
  return `<div class="donor-avatar">${avatar}${image}</div>`;
}
function releaseAvatarPreview() {
  if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
  avatarPreviewUrl = null;
}
function updateAvatarPreview(key, path = "") {
  $("donorAvatarKey").value = AVATARS[key] ? key : "person-1";
  $("donorAvatarPath").value = path;
  $("donorAvatarFallback").textContent = AVATARS[$("donorAvatarKey").value];
  const image = $("donorAvatarImage");
  const src = path ? avatarUrl(path) : "";
  image.hidden = !src;
  if (src) image.src = src;
  else image.removeAttribute("src");
  document.querySelectorAll("[data-avatar-key]").forEach(button =>
    {
      const selected = button.dataset.avatarKey === $("donorAvatarKey").value;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  );
}
function openDonorEditor() {
  $("donorForm").dataset.requestAfterSave="false";
  const donor = currentUser && donors.find(item => item.user_id === currentUser.id);
  $("donorForm").reset();
  $("donorMessage").textContent = "";
  selectedAvatarFile = null;
  releaseAvatarPreview();
  $("donorDisplayName").value = donor?.display_name || "Community donor";
  $("donorBlood").value = donor?.blood_group || "";
  $("donorCity").value = donor?.city || "";
  $("donorPhone").value = donor?.phone || "";
  $("donorSharePhone").checked = Boolean(donor?.share_phone);
  $("donorEmailAlerts").checked = Boolean(donor?.receive_request_emails);
  $("donorAvailable").value = String(donor?.available ?? true);
  $("donorNote").value = donor?.note || "";
  $("donorLatitude").value = donor?.latitude ?? "";
  $("donorLongitude").value = donor?.longitude ?? "";
  $("donorLocationStatus").textContent = donor?.latitude != null
    ? "Location saved privately. Public distance uses an approximate area."
    : "Location is optional. Only an approximate area is shown to visitors.";
  $("donorAvatarFile").value = "";
  updateAvatarPreview(donor?.avatar_key || "person-1", donor?.avatar_path || "");
  closeModal("profileModal");
  openModal("donorModal");
}
function dateText(value) {
  if (!value) return "Date not specified";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Date not specified" : d.toLocaleString([], {dateStyle:"medium",timeStyle:"short"});
}
function neededByText(value) {
  if (!value) return "Time flexible";
  const deadline = new Date(value);
  const remainingMs = deadline.getTime() - Date.now();
  if (Number.isNaN(remainingMs)) return dateText(value);
  if (remainingMs <= 0) return `Deadline passed · ${dateText(value)}`;
  const hours = Math.ceil(remainingMs / 3600000);
  return hours <= 24 ? `Needed within ${hours} hour${hours === 1 ? "" : "s"}` : dateText(value);
}
function requestNeededBy(request) {
  if (request.needed_by) return request.needed_by;
  if (request.created_at) return new Date(new Date(request.created_at).getTime() + 24 * 3600000).toISOString();
  return null;
}
function showToast(message) {
  const t=$("toast"); t.textContent=message; t.classList.add("show");
  clearTimeout(showToast.timer); showToast.timer=setTimeout(()=>t.classList.remove("show"),3000);
}
function openModal(id) { $(id).classList.remove("hidden"); document.body.style.overflow="hidden"; }
function closeModal(id) { $(id).classList.add("hidden"); if (!document.querySelector(".modal-backdrop:not(.hidden)")) document.body.style.overflow=""; }
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>closeModal(b.dataset.close)));
document.querySelectorAll(".modal-backdrop").forEach(back=>back.addEventListener("click",e=>{if(e.target===back)closeModal(back.id)}));
document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(m=>closeModal(m.id));});
$("year").textContent=new Date().getFullYear();
const donorPhoneLabel=$("donorPhone").closest("label");
donorPhoneLabel.childNodes[0].textContent="Donor mobile number ";
$("donorPhone").placeholder="Include country code, e.g. +91 98765 43210";
$("backendNote").textContent = hasSupabaseConfig
  ? "Supabase is configured. Apply the latest database schema and deploy the required Edge Functions before testing all features."
  : "Supabase is not configured. Add your project URL and publishable key in supabase-config.js, then apply supabase-schema.sql. Account, donor and request features remain unavailable until setup is complete.";

$("menuToggle").addEventListener("click",()=>$("mainNav").classList.toggle("open"));
document.querySelectorAll("#mainNav a").forEach(a=>a.addEventListener("click",()=>$("mainNav").classList.remove("open")));
["navLogin"].forEach(id=>$(id).addEventListener("click",()=>setAuthMode("login")));
$("navSignup").onclick=()=>setAuthMode("signup","dashboard");
["heroDonate","ctaJoin"].forEach(id=>$(id).addEventListener("click",()=>currentUser?openDonorEditor():setAuthMode("signup","donor")));
$("heroRequest").addEventListener("click",()=>currentUser?openModal("requestModal"):setAuthMode("signup","request"));
$("newRequestBtn").addEventListener("click",()=>currentUser?openModal("requestModal"):setAuthMode("signup","request"));
function answerHomeAssistant(question){
  const result=window.LifelineAssistant?.answer(question);
  if(!result)return;
  const [reply,url,label]=result;
  const answer=$("homeAssistantAnswer");
  const heading=document.createElement("strong");
  heading.textContent=question;
  const description=document.createElement("p");
  description.textContent=reply;
  const link=document.createElement("a");
  link.href=url;
  link.textContent=label+" →";
  answer.replaceChildren(heading,description,link);
  answer.hidden=false;
}
$("homeAssistantForm").addEventListener("submit",event=>{
  event.preventDefault();
  const question=$("homeAssistantQuestion").value.trim();
  if(!question)return;
  answerHomeAssistant(question);
  $("homeAssistantQuestion").value="";
});
document.querySelectorAll("[data-assistant-question]").forEach(button=>
  button.addEventListener("click",()=>answerHomeAssistant(button.dataset.assistantQuestion))
);
document.querySelectorAll("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>setAuthMode(b.dataset.authMode,$("authIntent").value)));
function setAuthMode(mode,intent="dashboard") {
  $("authIntent").value=intent;
  $("intentWrap").hidden=mode==="login"||!!new URLSearchParams(location.search).get("request")||!!new URLSearchParams(location.search).get("next");
  $("authPassword").autocomplete=mode==="login"?"current-password":"new-password";
  authMode=mode;
  document.querySelectorAll("[data-auth-mode]").forEach(b=>b.classList.toggle("active",b.dataset.authMode===mode));
  $("authNameWrap").classList.toggle("hidden",mode==="login");
  $("authName").required=mode==="signup";
  $("authEmail").type=mode==="signup"?"email":"text";
  $("authEmail").inputMode=mode==="signup"?"email":"text";
  $("authIdentifierLabel").textContent=mode==="signup"?"Email address":"Email or mobile number";
  $("authEmail").placeholder=mode==="signup"?"you@example.com":"Email or mobile in international format (+country code)";
  $("authIdentifierHint").textContent=mode==="signup"
    ?"Use an email address you can access. Never share your password."
    :"For phone login, enter the verified number in international format, e.g. +14155552671.";
  $("passwordResetButton").classList.toggle("hidden",mode!=="login");
  $("resendConfirmationButton").classList.toggle("hidden",mode!=="login");
  $("authTitle").textContent=mode==="login"?"Welcome back.":"Your account, your impact.";
  $("authSubmit").textContent=mode==="login"?"Log in":"Create my account";
  $("authMessage").textContent=""; $("authMessage").className="form-message";
  openModal("authModal");
}
function setMessage(id,msg,success=false){$(id).textContent=msg;$(id).className="form-message"+(success?" success":"");}

let recoveryUserId=null;
function requestReset(message=""){
  recoveryUserId=null;
  $("recoveryPassword").value="";
  $("recoveryEmail").value=$("authEmail").value.includes("@") ? $("authEmail").value.trim() : "";
  $("recoveryMessage").classList.remove("success");
  $("recoveryEmailWrap").classList.remove("hidden");
  $("recoveryPasswordWrap").classList.add("hidden");
  $("recoveryEmail").required=true;
  $("recoveryPassword").required=false;
  $("recoveryTitle").textContent="Reset your password";
  $("recoveryIntro").textContent="We will email you a secure password reset link.";
  $("recoverySubmit").textContent="Send reset link";
  $("recoveryMessage").textContent=message;
  $("recoveryForm").dataset.mode="request";
  if(!$("recoveryDialog").open)$("recoveryDialog").showModal();
}
$("passwordResetButton").addEventListener("click",()=>requestReset());
function choosePassword(userId){
  recoveryUserId=userId;
  $("recoveryForm").reset();
  $("recoveryEmailWrap").classList.add("hidden");
  $("recoveryPasswordWrap").classList.remove("hidden");
  $("recoveryEmail").required=false;
  $("recoveryPassword").required=true;
  $("recoveryTitle").textContent="Choose a new password";
  $("recoveryIntro").textContent="Enter at least 8 characters for your Lifeline account.";
  $("recoverySubmit").textContent="Update password";
  $("recoveryMessage").classList.remove("success");
  $("recoveryMessage").textContent="";
  $("recoveryForm").dataset.mode="update";
  if(!$("recoveryDialog").open)$("recoveryDialog").showModal();
  $("recoveryPassword").focus();
}
$("recoveryDialog").addEventListener("close",()=>{
  recoveryUserId=null;
  $("recoveryPassword").value="";
});
$("resendConfirmationButton").addEventListener("click",async()=>{
  if(!sb){setMessage("authMessage","Supabase is not configured. Add the project URL and publishable key before using accounts.");return;}
  const email=$("authEmail").value.trim().toLowerCase();
  if(!email.includes("@")){setMessage("authMessage","Confirmation email can only be resent to an email address. Phone accounts must be verified through Supabase phone authentication.");$("authEmail").focus();return;}
  $("resendConfirmationButton").disabled=true;
  try{
    const {error}=await sb.auth.resend({type:"signup",email,options:{emailRedirectTo:confirmationTarget()}});
    if(error)throw error;
    setMessage("authMessage","If the account needs confirmation, a new email has been sent.",true);
  }catch(error){setMessage("authMessage",error.message||"Could not resend confirmation email.");}
  finally{$("resendConfirmationButton").disabled=false;}
});
$("cancelRecovery").addEventListener("click",()=>$("recoveryDialog").close());
$("recoveryForm").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!sb){$("recoveryMessage").textContent="Supabase is not configured. Add the project URL and publishable key before using accounts.";return;}
  const submit=$("recoverySubmit");
  submit.disabled=true;
  $("recoveryMessage").classList.remove("success");
  $("recoveryMessage").textContent="Please wait…";
  try{
    if($("recoveryForm").dataset.mode==="update"){
      if(!recoveryUserId||recoveryUserId!==currentUser?.id){
        requestReset("This reset session is no longer active. Request a new link.");
        return;
      }
      const {error}=await sb.auth.updateUser({password:$("recoveryPassword").value});
      if(error)throw error;
      $("recoveryDialog").close();
      history.replaceState(null,"",location.pathname+location.search);
      showToast("Your password has been updated.");
    }else{
      const email=$("recoveryEmail").value.trim().toLowerCase();
      const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:config.recoveryUrl || new URL("./",location.href).href});
      if(error)throw error;
      $("recoveryMessage").textContent="If that account exists, check your email. Open the newest link to choose a password on Lifeline.";
      $("recoveryMessage").classList.add("success");
    }
  }catch(error){$("recoveryMessage").textContent=error.message||"Could not complete password reset.";}
  finally{submit.disabled=false;}
});

function clearPrivateFields() {
  for (const id of ["donorForm","requestForm","authForm","recoveryForm","reportForm"]) $(id).reset();
  for (const id of ["donorLatitude","donorLongitude","donorAvatarPath"]) $(id).value="";
  for (const id of ["profileContent","requestDetailContent","profileTitle","donorMessage","requestMessage","authMessage","reportMessage","recoveryMessage"]) $(id).replaceChildren();
  document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(modal=>closeModal(modal.id));
  document.querySelectorAll("dialog[open]").forEach(dialog=>dialog.close());
  selectedAvatarFile=null;
  pendingReport=null;
  userCoords=null;
  releaseAvatarPreview();
  updateAvatarPreview("person-1");
  currentProfile=null;
  profileLoadError=null;
}
async function refreshSession() {
  if (!sb) throw new Error("Supabase is not configured. Add the project URL and publishable key to supabase-config.js.");
  sb.auth.onAuthStateChange((_event,session)=>{
    if(currentUser && currentUser.id!==session?.user?.id)clearPrivateFields();
    currentUser=session?.user||null;
    updateNav();
    if(_event==="PASSWORD_RECOVERY" && currentUser){
      choosePassword(currentUser.id);
      return;
    }
    if(_event==="INITIAL_SESSION")return;
    setTimeout(async()=>{
      try { await loadCurrentProfile();updateNav();await loadData(); }
      catch(error){
        console.error("Could not refresh Lifeline account data:",error);
        showToast("Could not refresh your account data.");
      }
    },0);
  });
  if(recoveryProblem){
    history.replaceState(null,"",location.pathname);
    requestReset("This link is expired or incomplete. Request a new password reset email.");
  }
  const {data:{session},error}=await sb.auth.getSession();
  if(error)throw error;
  currentUser=session?.user||null;
  if(currentUser) await loadCurrentProfile();
  updateNav();
}
function updateNav() {
  $("navLogin").classList.toggle("hidden",!!currentUser);
  $("navSignup").classList.toggle("hidden",!!currentUser);
  $("navDashboard").classList.toggle("hidden",!currentUser);
  window.LifelineUI?.syncMenuAuth?.();
}
async function loadCurrentProfile() {
  if(!currentUser){currentProfile=null;profileLoadError=null;return;}
  const fallback={id:currentUser.id,full_name:currentUser.user_metadata?.full_name||"",email:currentUser.email};
  try{
    const {data,error}=await sb.from("profiles").select("*").eq("id",currentUser.id).maybeSingle();
    if(currentUser?.id!==fallback.id)return;
    if(error)throw error;
    currentProfile=data||fallback;
    profileLoadError=null;
  }catch(error){
    if(currentUser?.id!==fallback.id)return;
    currentProfile=fallback;
    profileLoadError=error;
    console.error("Could not load saved profile details:",error);
    showToast("Saved profile details could not be loaded. Check the Supabase schema and access policies.");
  }
}
$("authForm").addEventListener("submit",async e=>{
  e.preventDefault();const name=$("authName").value.trim(),email=$("authEmail").value.trim().toLowerCase(),password=$("authPassword").value;
  $("authSubmit").disabled=true;setMessage("authMessage","Please wait…");
  try {
    if(!sb)throw new Error("Supabase is not configured. Add the project URL and publishable key before creating an account.");
    if(authMode==="signup"){
      const {data,error}=await sb.auth.signUp({email,password,options:{data:{full_name:name},emailRedirectTo:confirmationTarget()}});if(error)throw error;
      if(data.session){
        currentUser=data.user;
        await ensureProfile(name,email);
        await loadCurrentProfile();
        closeModal("authModal");
        showToast("Account created and you are now logged in.");
      }else{
        $("authPassword").value="";
        setMessage("authMessage","Check your inbox for a confirmation link, then log in. If needed, choose Log in to resend the email.",true);
        return;
      }
    } else {
      const isEmail = email.includes("@");
      const normalizedPhone = email.replace(/[\s().-]/g, "");
      if (!isEmail && !/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
        throw new Error("Enter a valid email address or a verified mobile number in international format, including + and country code.");
      }
      const credentials = isEmail ? {email, password} : {phone: normalizedPhone, password};
      const {data,error}=await sb.auth.signInWithPassword(credentials);if(error)throw error;
      currentUser=data.user;await loadCurrentProfile();closeModal("authModal");showToast("Welcome back.");
    }
    if(!currentUser)return;
    $("authPassword").value="";
    updateNav();
    if(returnAfterLogin(true))return;
    if(authMode==="signup" && $("authIntent").value==="dashboard" && !["#profile","#request"].includes(location.hash)){
      location.replace("dashboard.html");
      return;
    }
    await loadData();
    if(resumeIntent())return;
    if(currentUser&&location.hash==="#profile")await openProfile();
    else if(currentUser&&location.hash==="#request")openModal("requestModal");
  } catch(err){setMessage("authMessage",err.message||"Something went wrong.");}
  finally{$("authSubmit").disabled=false;}
});
async function ensureProfile(name,email){
  const {error}=await sb.from("profiles").upsert({id:currentUser.id,full_name:name,email},{onConflict:"id"});
  if(error)throw new Error(`Account created, but your profile could not be saved: ${error.message}`);
}
async function signOut() {
  try {
    const {error}=await sb.auth.signOut();
    if(error){
      console.warn("Server signout error, signing out locally:", error);
      await sb.auth.signOut({scope:"local"});
    }
  } catch(err) {
    console.warn("Signout error:", err);
    try { await sb.auth.signOut({scope:"local"}); } catch(_) {}
  } finally {
    clearPrivateFields();
    currentUser=null;
    currentProfile=null;
    profileLoadError=null;
    updateNav();
    closeModal("profileModal");
    await loadData();
    showToast("You have logged out.");
  }
}

async function loadData(){
  if(!sb)throw new Error("Supabase is not configured. Add the project URL and publishable key to supabase-config.js.");
  let [d,r]=await Promise.all([
    sb.from("public_donors").select("*").order("created_at",{ascending:false}),
    sb.from("open_blood_requests").select("id,patient_name,blood_group,hospital,city,units,needed_by,emergency,details,status,reviewed,created_at").order("created_at",{ascending:false})
  ]);
  if(d.error&&d.error.message&&d.error.message.includes("avatar_path")){
    d=await sb.from("public_donors").select("id,display_name,blood_group,city,phone,share_phone,available,note,latitude,longitude,reviewed,created_at").order("created_at",{ascending:false});
  }
  if(d.error)throw new Error(`Could not load donor listings: ${d.error.message}`);
  if(r.error)throw new Error(`Could not load open requests: ${r.error.message}`);
  donors=(d.data||[]).map(x=>({...x,user_id:null,full_name:x.display_name||"Lifeline donor"}));
  if(currentUser){
    let {data:ownDonor,error:ownDonorError}=await sb.from("donors")
      .select("id,user_id,display_name,avatar_path,avatar_key,blood_group,city,phone,share_phone,receive_request_emails,available,note,latitude,longitude,reviewed_at,created_at")
      .eq("user_id",currentUser.id).maybeSingle();
    if(ownDonorError&&ownDonorError.message&&ownDonorError.message.includes("avatar_path")){
      const retry=await sb.from("donors")
        .select("id,user_id,display_name,blood_group,city,phone,share_phone,receive_request_emails,available,note,latitude,longitude,reviewed_at,created_at")
        .eq("user_id",currentUser.id).maybeSingle();
      ownDonor=retry.data;ownDonorError=retry.error;
    }
    if(ownDonorError)throw new Error(`Could not load your donor profile: ${ownDonorError.message}`);
    if(ownDonor){
      const index=donors.findIndex(donor=>donor.id===ownDonor.id);
      const own={availability_days:donors[index]?.availability_days,...ownDonor,reviewed:Boolean(ownDonor.reviewed_at),full_name:ownDonor.display_name||"Lifeline donor"};
      if(index>=0)donors[index]=own;else donors.unshift(own);
    }
  }
  requests=r.data||[];
  renderDonors();renderRequests();$("statDonors").textContent=donors.length;
}
function renderDonors(){
  const q=$("donorSearch").value.trim().toLowerCase(),blood=$("bloodFilter").value,avail=$("availabilityFilter").value;
  let list=donors.filter(d=>(!blood||d.blood_group===blood)&&(!avail||String(d.available)===avail)&&(!q||`${d.full_name} ${d.city}`.toLowerCase().includes(q)));
  if(userCoords)list=list.map(d=>({...d,_distance:distanceKm(userCoords.lat,userCoords.lon,d.latitude==null||d.latitude===""?NaN:Number(d.latitude),d.longitude==null||d.longitude===""?NaN:Number(d.longitude))})).sort((a,b)=>a._distance-b._distance);
  $("donorCount").textContent=`${list.length} donor profile${list.length===1?"":"s"} found`;
  $("donorGrid").innerHTML=list.length?list.map(d=>`<article class="donor-card"><div class="donor-top">${avatarMarkup(d)}<div><h3 class="donor-name">${escapeHtml(d.full_name||"Lifeline donor")}</h3><div class="donor-location">⌖ ${escapeHtml(d.city||"Location not added")}${Number.isFinite(d._distance)?` · about ${Math.round(d._distance)} km away`:""}</div></div><div class="blood-badge">${escapeHtml(d.blood_group)}</div></div>${d.reviewed?'<span class="reviewed-badge">✓ Details reviewed</span>':""}<div class="donor-status ${d.available?"":"offline"}"><span>●</span>${d.available?(window.LifelineUI?.availability?.(d.availability_days)||"Available to donate"):"Not available right now"}</div><p class="donor-note">${escapeHtml(d.note||"A community member willing to connect.")}</p><div class="donor-card-actions"><button class="btn btn-outline" data-donor-profile="${escapeHtml(d.id)}">View profile</button>${d.share_phone&&d.phone?`<a class="btn btn-primary" href="tel:${escapeHtml(d.phone)}">Contact donor</a>`:`<button class="btn btn-primary" data-contact="${escapeHtml(d.id)}">Invite donor</button>`}<button class="btn btn-outline btn-small" data-report-kind="donor" data-report-id="${escapeHtml(d.id)}">Report</button></div></article>`).join(""):`<div class="empty-state">${donors.length?"No donor profiles match these filters.":"No donor profiles are listed yet."}<div class="empty-actions"><button type="button" class="btn btn-outline btn-small"></button><a href="requests.html#requestFormSection">Post a request</a></div></div>`;
  if(!list.length){
    const action=$("donorGrid").querySelector("button");
    action.textContent=donors.length?"Clear filters":"Register as a donor";
    action.onclick=()=>{
      if(!donors.length)return $("heroDonate").click();
      for(const id of ["donorSearch","bloodFilter","availabilityFilter"])$(id).value="";
      renderDonors();
      $("donorSearch").focus();
    };
  }
  renderDonorMap(list);
  document.querySelectorAll("[data-donor-profile]").forEach(b=>b.addEventListener("click",()=>showDonorProfile(b.dataset.donorProfile)));
  document.querySelectorAll("[data-contact]").forEach(b=>b.addEventListener("click",()=>contactDonor(b.dataset.contact)));
  document.querySelectorAll("[data-report-kind]").forEach(b=>b.addEventListener("click",()=>openReport(b.dataset.reportKind,b.dataset.reportId)));
}
function renderDonorMap(list){
  const mapElement=$("donorMap"),pins=$("donorMapPins"),status=$("donorMapStatus");
  const locations=new Map();
  list.forEach(donor=>{
    if(donor.latitude==null||donor.latitude===""||donor.longitude==null||donor.longitude==="")return;
    const latitude=Number(donor.latitude),longitude=Number(donor.longitude);
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude < -90||latitude > 90||longitude < -180||longitude > 180)return;
    const roundedLatitude=Math.round(latitude*100)/100,roundedLongitude=Math.round(longitude*100)/100;
    const key=`${roundedLatitude},${roundedLongitude}`;
    locations.set(key,(locations.get(key)||0)+1);
  });
  if(!locations.size){
    pins.innerHTML="";
    mapElement.classList.add("map-empty");
    status.textContent="No approximate map locations are available for these donors yet. Search by city or area instead.";
    return;
  }
  mapElement.classList.remove("map-empty");
  const areas=Array.from(locations,([key,count])=>{
    const [latitude,longitude]=key.split(",").map(Number);
    return {latitude,longitude,count};
  });
  const minLatitude=Math.min(...areas.map(area=>area.latitude)),maxLatitude=Math.max(...areas.map(area=>area.latitude));
  const minLongitude=Math.min(...areas.map(area=>area.longitude)),maxLongitude=Math.max(...areas.map(area=>area.longitude));
  pins.innerHTML=areas.map(area=>{
    const left=maxLongitude===minLongitude?50:12+(area.longitude-minLongitude)/(maxLongitude-minLongitude)*76;
    const top=maxLatitude===minLatitude?50:88-(area.latitude-minLatitude)/(maxLatitude-minLatitude)*76;
    return `<span class="donor-map-pin" style="left:${left.toFixed(2)}%;top:${top.toFixed(2)}%" role="img" aria-label="${area.count} donor profile${area.count===1?"":"s"} in an approximate area"><span>${area.count}</span></span>`;
  }).join("");
  status.textContent=`${locations.size} approximate area${locations.size===1?"":"s"} shown. Pins are grouped and rounded to about 1 km; names, blood groups, and contact details are not shown. This preview stays in your browser.`;
}
function isUrgentRequest(request){const neededBy=requestNeededBy(request);return Boolean(request.emergency)||(neededBy&&new Date(neededBy).getTime()-Date.now()<=7200000);}
bindRequestSharing($("requestGrid"),id=>requests.find(r=>r.id===id));
function renderRequests(){
  const activeRequests=requests.filter(r=>!requestNeededBy(r)||new Date(requestNeededBy(r)).getTime()>Date.now());
  $("statRequests").textContent=activeRequests.length;
  $("requestGrid").innerHTML=activeRequests.length?activeRequests.map(r=>`<article class="request-card ${isUrgentRequest(r)?"emergency":""}"><div class="request-card-head"><span class="urgent-tag">${isUrgentRequest(r)?"🚨 EMERGENCY REQUEST":"OPEN REQUEST"}</span><span class="request-blood">${escapeHtml(r.blood_group)}</span></div><h3>${escapeHtml(r.patient_name||"Blood request")}</h3>${r.reviewed?'<span class="reviewed-badge">✓ Details reviewed</span>':""}<div class="request-place">⌖ ${escapeHtml(r.hospital||r.location||"Location not specified")}, ${escapeHtml(r.city||"")}</div><div class="request-meta"><span>🩸 ${Number(r.units)||1} unit(s) needed</span><span>◷ ${escapeHtml(neededByText(requestNeededBy(r)))}</span></div><button class="btn btn-outline" data-request="${escapeHtml(r.id)}">I may be able to help →</button><button class="btn btn-outline btn-small" data-share-request="${escapeHtml(r.id)}">Share request</button><button type="button" class="btn btn-outline btn-small" data-whatsapp="${escapeHtml(r.id)}">WhatsApp card</button><button class="btn btn-outline btn-small" data-report-kind="request" data-report-id="${escapeHtml(r.id)}">Report request</button></article>`).join(""):`<div class="empty-state">There are no open requests right now.<div class="empty-actions"><a class="btn btn-primary btn-small" href="requests.html#requestFormSection">Post a blood request</a></div></div>`;
  document.querySelectorAll("[data-request]").forEach(b=>b.addEventListener("click",()=>respondRequest(b.dataset.request)));
  document.querySelectorAll("[data-report-kind]").forEach(b=>b.addEventListener("click",()=>openReport(b.dataset.reportKind,b.dataset.reportId)));
}
$("applyFilters").addEventListener("click",renderDonors);$("donorSearch").addEventListener("input",renderDonors);$("bloodFilter").addEventListener("change",renderDonors);$("availabilityFilter").addEventListener("change",renderDonors);
$("locateMe").addEventListener("click",()=>{
  if(!navigator.geolocation){showToast("Location is not supported by this browser.");return;}
  $("locateMe").disabled=true;$("locateMe").textContent="Finding location…";
  navigator.geolocation.getCurrentPosition(pos=>{userCoords={lat:pos.coords.latitude,lon:pos.coords.longitude};renderDonors();$("locateMe").disabled=false;$("locateMe").textContent="⌖ Location enabled";showToast("Location enabled. Distance sorting works for profiles with coordinates.");},err=>{showToast(err.code===1?"Location permission was denied. You can still search by area.":"Could not get location. Try again or search by area.");$("locateMe").disabled=false;$("locateMe").textContent="⌖ Use my location";},{enableHighAccuracy:false,timeout:10000});
});
function distanceKm(lat1,lon1,lat2,lon2){if(![lat1,lon1,lat2,lon2].every(Number.isFinite))return Infinity;const r=Math.PI/180,a=Math.sin((lat2-lat1)*r/2)**2+Math.cos(lat1*r)*Math.cos(lat2*r)*Math.sin((lon2-lon1)*r/2)**2;return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));}

$("donorUseLocation").addEventListener("click",()=>{
  if(!navigator.geolocation){$("donorLocationStatus").textContent="Location is not supported by this browser.";return;}
  $("donorUseLocation").disabled=true;$("donorLocationStatus").textContent="Waiting for location permission…";
  navigator.geolocation.getCurrentPosition(position=>{
    $("donorLatitude").value=String(position.coords.latitude);$("donorLongitude").value=String(position.coords.longitude);
    $("donorLocationStatus").textContent="Location saved privately. Public distance uses an approximate area.";
    $("donorUseLocation").disabled=false;
  },error=>{
    $("donorLocationStatus").textContent=error.code===1?"Location permission was denied. You can still use city/area search.":"Could not get your location. Try again or use city/area search.";
    $("donorUseLocation").disabled=false;
  },{enableHighAccuracy:false,timeout:10000});
});

document.querySelectorAll("[data-avatar-key]").forEach(button=>button.addEventListener("click",()=>{
  selectedAvatarFile = null;
  releaseAvatarPreview();
  $("donorAvatarFile").value = "";
  updateAvatarPreview(button.dataset.avatarKey);
}));
$("donorAvatarFile").addEventListener("change",()=>{
  const file = $("donorAvatarFile").files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    $("donorAvatarFile").value = "";
    setMessage("donorMessage", "Choose a JPEG, PNG or WebP image smaller than 5 MB.");
    return;
  }
  selectedAvatarFile = file;
  releaseAvatarPreview();
  avatarPreviewUrl = URL.createObjectURL(file);
  $("donorAvatarImage").src = avatarPreviewUrl;
  $("donorAvatarImage").hidden = false;
  document.querySelectorAll("[data-avatar-key]").forEach(button => {
    button.classList.remove("selected");
    button.setAttribute("aria-pressed", "false");
  });
  $("donorAvatarPath").value = "";
});
async function prepareAvatarImage(file) {
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = sourceUrl;
    await image.decode();
    const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) throw new Error("Could not process the selected image.");
    if (blob.size > 2 * 1024 * 1024) throw new Error("The resized image is still too large. Choose a smaller image.");
    return blob;
  } catch (error) {
    if (error instanceof Error && error.message === "The resized image is still too large. Choose a smaller image.") throw error;
    throw new Error("Could not read that image. Choose a valid JPEG, PNG or WebP file.");
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

$("donorForm").addEventListener("submit",async e=>{
  e.preventDefault();if(!currentUser){setAuthMode("signup");return;}
  const donorPhone=$("donorPhone").value.trim();
  if(!validContactNumber(donorPhone)){setMessage("donorMessage","Enter a valid mobile number with 7 to 15 digits, or leave it blank.");return;}
  const latitude=$("donorLatitude").value?Number($("donorLatitude").value):null,longitude=$("donorLongitude").value?Number($("donorLongitude").value):null;
  const oldAvatarPath = donors.find(donor => donor.user_id === currentUser.id)?.avatar_path || "";
  let uploadedAvatarPath = null;
  let profileSaved = false;
  let oldPhotoCleanupFailed = false;
  try{
    let avatarPath = $("donorAvatarPath").value || null;
    if (selectedAvatarFile) {
      const image = await prepareAvatarImage(selectedAvatarFile);
      uploadedAvatarPath = `${currentUser.id}/${crypto.randomUUID()}.jpg`;
      const {error:uploadError} = await sb.storage.from("donor-avatars").upload(uploadedAvatarPath, image, {
        contentType: "image/jpeg",
        cacheControl: "3600",
        upsert: false
      });
      if (uploadError) throw uploadError;
      avatarPath = uploadedAvatarPath;
    }
    const record={user_id:currentUser.id,display_name:$("donorDisplayName").value.trim(),avatar_path:avatarPath,avatar_key:$("donorAvatarKey").value,blood_group:$("donorBlood").value,city:$("donorCity").value.trim(),phone:donorPhone||null,share_phone:$("donorSharePhone").checked,receive_request_emails:$("donorEmailAlerts").checked,available:$("donorAvailable").value==="true",note:$("donorNote").value.trim()||null,latitude,longitude};
    let {error}=await sb.from("donors").upsert(record,{onConflict:"user_id"});
    if(error&&error.message&&error.message.includes("avatar_path")){
      const {avatar_path,avatar_key,...fallbackRecord}=record;
      const retry=await sb.from("donors").upsert(fallbackRecord,{onConflict:"user_id"});
      error=retry.error;
    }
    if(error)throw error;
    profileSaved = true;
    if (oldAvatarPath && oldAvatarPath !== avatarPath) {
      const {error:removeError} = await sb.storage.from("donor-avatars").remove([oldAvatarPath]);
      if (removeError) {
        oldPhotoCleanupFailed = true;
        console.error("Donor profile saved, but the previous photo could not be removed:", removeError);
      }
    }
    const {error:historyError}=await sb.from("activity_history").insert({user_id:currentUser.id,record_type:"account",title:"Donor profile saved",details:`Registered as ${record.blood_group} donor in ${record.city}`});
    if(historyError)console.warn("History record:",historyError);
    setMessage("donorMessage",oldPhotoCleanupFailed?"Donor profile saved, but the previous photo could not be removed from storage.":"Donor profile saved.",true);
    selectedAvatarFile = null;
    releaseAvatarPreview();
    await loadData();showToast("Your donor profile is saved.");setTimeout(()=>{closeModal("donorModal");if(currentUser&&$("donorForm").dataset.requestAfterSave==="true")openModal("requestModal");},650);
  }catch(err){
    if(uploadedAvatarPath && !profileSaved){
      const {error:cleanupError} = await sb.storage.from("donor-avatars").remove([uploadedAvatarPath]);
      if(cleanupError)console.error("Could not clean up an unlinked donor photo:",cleanupError);
    }
    if(profileSaved){
      console.error("Donor profile saved, but the page could not refresh:",err);
      setMessage("donorMessage",oldPhotoCleanupFailed
        ? "Donor profile saved, but the page could not refresh and the old photo could not be removed. Reload the page or contact support."
        : "Donor profile saved, but the page could not refresh. Reload to see the updated profile.",true);
    }else setMessage("donorMessage",err.message||"Could not save donor profile.");
  }
});
$("requestForm").addEventListener("submit",async e=>{
  e.preventDefault();if(!currentUser){setAuthMode("signup");return;}
  const form=e.currentTarget;
  const submit=form.querySelector('[type="submit"]');
  if(submit.disabled)return;
  submit.disabled=true;
  setMessage("requestMessage","Saving request...");
  try {
    const message=await saveBloodRequest(sb,form);
    form.reset();
    closeModal("requestModal");
    setMessage("requestMessage","");
    showToast(message);
    try { await loadData(); }
    catch { showToast("Request saved. Refresh the page to update listings."); }
  } catch(error) {
    setMessage("requestMessage",error.message||"Check your requests before trying again.");
  } finally {
    submit.disabled=false;
  }
});

function openReport(targetType,targetId){
  if(!currentUser){setAuthMode("login");showToast("Log in to send a report.");return;}
  pendingReport={targetType,targetId};
  $("reportForm").reset();$("reportMessage").textContent="";
  $("reportDialog").showModal();
}
$("cancelReport").addEventListener("click",()=>$("reportDialog").close());
$("reportForm").addEventListener("submit",async event=>{
  event.preventDefault();if(!pendingReport||!currentUser)return;
  const report={reporter_id:currentUser.id,target_type:pendingReport.targetType,target_id:pendingReport.targetId,reason:$("reportReason").value,details:$("reportDetails").value.trim()||null};
  try{
    const {error}=await sb.from("content_reports").insert(report);
    if(error?.code==="23505")throw new Error("You have already reported this item.");
    if(error)throw error;
    $("reportDialog").close();showToast("Report sent for review.");
  }catch(error){$("reportMessage").textContent=`Could not send report: ${error.message||"Please try again."}`;}
});
async function contactDonor(id){
  const d=donors.find(x=>x.id===id);if(!d)return;
  if(d.share_phone&&d.phone){window.location.href=`tel:${d.phone}`;return;}
  if(!currentUser){showToast("Sign in to invite a donor.");setAuthMode("login");return;}
  await window.LifelineUI.invite(sb,id);
}
function showDonorProfile(id){
  const d=donors.find(x=>x.id===id);if(!d)return;
  $("profileContent").innerHTML=`<div class="profile-panel donor-public-profile">${avatarMarkup(d)}<h3>${escapeHtml(d.full_name||"Lifeline donor")}</h3><div class="profile-row"><span>Blood group</span><strong>${escapeHtml(d.blood_group)}</strong></div><div class="profile-row"><span>Location</span><strong>${escapeHtml(d.city||"Not provided")}</strong></div><div class="profile-row"><span>Availability</span><strong>${d.available?"Available":"Not available"}</strong></div><div class="profile-row"><span>Contact</span><strong>${d.share_phone&&d.phone?escapeHtml(d.phone):"Private — donor has not shared this number"}</strong></div><p class="donor-note">${escapeHtml(d.note||"No additional note.")}</p>${d.share_phone&&d.phone?`<a class="btn btn-primary btn-full" href="tel:${escapeHtml(d.phone)}">Contact donor</a>`:`<button class="btn btn-primary btn-full" id="profileContact">Invite to my request</button><p class="form-hint">The donor can review your public request before offering help.</p>`}<button class="btn btn-outline btn-full" id="profileReportDonor">Report donor profile</button></div>`;
  const b=$("profileContact");if(b)b.addEventListener("click",()=>{closeModal("profileModal");contactDonor(id);});
  $("profileReportDonor").addEventListener("click",()=>openReport("donor",id));
  openModal("profileModal");
}
async function respondRequest(id){
  const r=requests.find(x=>x.id===id);if(!r)return;
  if(!currentUser){setAuthMode("signup");showToast("Create an account to see request details and offer help.");return;}
  try{
    // Check if it's own request
    const {data:ownReq}=await sb.from("blood_requests").select("id").eq("id",id).eq("user_id",currentUser.id).maybeSingle();
    if(ownReq){
      showToast("This is your own blood request! Other donors will use this button to offer help to you.");
      return;
    }

    const neededByDate = r.needed_by ? new Date(r.needed_by) : null;
    const urgencyText = neededByDate
      ? (neededByDate.getTime()<Date.now() ? "Deadline passed" : `By ${neededByDate.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})} · ${neededByDate.toLocaleDateString()}`)
      : "As soon as possible";

    // Render the modal
    const detailEl = $("requestDetailContent");
    detailEl.innerHTML=`
      <div class="profile-panel" style="margin-bottom:14px">
        <div class="profile-row"><span>Blood group needed</span><strong style="color:#b91c32;font-size:18px">${escapeHtml(r.blood_group)}</strong></div>
        <div class="profile-row"><span>Hospital / location</span><strong>${escapeHtml(r.hospital||"Not specified")}</strong></div>
        <div class="profile-row"><span>City</span><strong>${escapeHtml(r.city||"Not specified")}</strong></div>
        <div class="profile-row"><span>Units needed</span><strong>${escapeHtml(String(r.units||1))}</strong></div>
        <div class="profile-row"><span>Urgency</span><strong>${escapeHtml(urgencyText)}</strong></div>
        ${r.details?`<div class="profile-row"><span>Details</span><strong>${escapeHtml(r.details)}</strong></div>`:""}
      </div>
      <p class="form-hint">Your public donor alias accompanies your offer. Private chat opens once the recipient accepts. Confirm eligibility with a qualified professional.</p>
      <button class="btn btn-outline btn-full" id="offerHelpRecordBtn">Send my offer to help</button>
      <div id="offerHelpMsg" class="form-message" style="margin-top:8px" aria-live="polite"></div>
    `;
    openModal("requestDetailModal");

    // Wire up offer-to-help button
    $("offerHelpRecordBtn").addEventListener("click", async () => {
      $("offerHelpRecordBtn").disabled=true;
      const message=$("offerHelpMsg");
      const button=$("offerHelpRecordBtn");
      message.textContent="Sending offer...";
      try {
        message.textContent=await submitHelpOffer(sb,id);
        button.textContent="Offer saved";
      } catch(error) {
        message.textContent="Offer could not be confirmed. "+error.message;
        button.disabled=false;
      }
    });
  }catch(err){showToast(err.message||"Could not load request details.");}
}

async function openProfile(){
  if(!currentUser){setAuthMode("login");return;}
  profileTab="personal";
  $("profileTitle").textContent=`Hello, ${(currentUser.user_metadata?.full_name||currentUser.email||"there").split(" ")[0]}`;
  $("profileContent").innerHTML=`<div class="empty-state">Loading your profile…</div>`;
  openModal("profileModal");
  await loadCurrentProfile();
  try{
    await renderProfile();
  }catch(error){
    console.error("Could not render the profile:",error);
    $("profileContent").innerHTML=`<p class="form-message" role="alert">${escapeHtml(error.message||"Your profile could not be loaded.")}</p>`;
  }
}
async function getHistory(){
  const {data,error}=await sb.from("activity_history").select("*").eq("user_id",currentUser.id).order("created_at",{ascending:false}).limit(100);
  if(error)throw error;
  return data||[];
}
async function renderProfile(){
  const ownerId=currentUser.id;
  const myDonor=donors.find(d=>d.user_id===currentUser.id);
  let history=[];
  let historyError=null;
  try{
    history=await getHistory();
  }catch(error){
    historyError=error;
    console.error("Could not load profile activity:",error);
  }
  const donorHistory=history.filter(entry=>entry.record_type==="donation"||entry.record_type==="response"||entry.title==="Donor profile saved");
  const renderHistoryEntries=entries=>historyError
    ?`<div class="empty-state">Activity history could not be loaded.</div>`
    :entries.length
    ?entries.map(entry=>`<div class="history-item"><strong>${escapeHtml(entry.title||entry.record_type||"Activity")}</strong>${escapeHtml(entry.details||"")}<div class="donor-location">${escapeHtml(dateText(entry.created_at))}</div></div>`).join("")
    :`<div class="empty-state">No recorded activity yet.</div>`;
  let myRequests=[];
  let requestsError=null;
  let contactsError=null;
  try{
    const {data,error}=await sb.from("blood_requests").select("id,blood_group,hospital,city,units,needed_by,emergency,status,reviewed_at,created_at").eq("user_id",currentUser.id).order("created_at",{ascending:false});
    if(error)throw error;
    myRequests=data||[];
  }catch(error){
    requestsError=error;
    console.error("Could not load profile requests:",error);
  }
  if(myRequests.length&&!requestsError){
    try{
      const {data:privateDetails,error:detailsError}=await sb.from("request_contacts").select("request_id,patient_name").eq("user_id",currentUser.id);
      if(detailsError)throw detailsError;
      const names=new Map((privateDetails||[]).map(item=>[item.request_id,item.patient_name]));
      myRequests=myRequests.map(request=>({...request,patient_name:names.get(request.id)||"Private requester"}));
    }catch(error){
      contactsError=error;
      console.error("Could not load private request names:",error);
    }
  }
  if(currentUser?.id!==ownerId)return;
  const profileErrors=[
    profileLoadError&&`Saved profile: ${profileLoadError.message||"could not be loaded"}`,
    historyError&&`Activity history: ${historyError.message||"could not be loaded"}`,
    requestsError&&`Blood requests: ${requestsError.message||"could not be loaded"}`,
    contactsError&&`Private request names: ${contactsError.message||"could not be loaded"}`
  ].filter(Boolean);
  $("profileTitle").textContent=`Hello, ${(currentProfile?.full_name||currentUser.email||"there").split(" ")[0]}`;
  const profileDisplayName=currentProfile?.full_name?.trim()||currentUser.email?.split("@")[0]||"Lifeline member";
  const profileInitial=Array.from(profileDisplayName)[0]?.toLocaleUpperCase()||"L";
  $("profileContent").innerHTML=`<section class="profile-summary"><div class="profile-summary-avatar" aria-hidden="true">${escapeHtml(profileInitial)}</div><div><p class="profile-summary-label">LIFELINE ACCOUNT</p><h3>${escapeHtml(profileDisplayName)}</h3><span>Manage your personal and donor details</span></div></section><div class="profile-tabs" role="group" aria-label="Profile sections"><button type="button" aria-pressed="${profileTab==="personal"}" data-profile-tab="personal" class="${profileTab==="personal"?"active":""}">Personal profile</button><button type="button" aria-pressed="${profileTab==="donor"}" data-profile-tab="donor" class="${profileTab==="donor"?"active":""}">Blood donor profile</button><button type="button" aria-pressed="${profileTab==="history"}" data-profile-tab="history" class="${profileTab==="history"?"active":""}">Donor history (${donorHistory.length})</button></div>${profileErrors.length?`<p class="form-message" role="alert">Some profile data could not be loaded: ${profileErrors.map(escapeHtml).join("; ")}</p>`:""}<div id="profilePanel"></div><div class="profile-actions"><button class="btn btn-primary" id="editDonor">${myDonor?"Edit donor profile":"Register as donor"}</button><button class="btn btn-outline" id="profileRequest">＋ New blood request</button><button class="btn btn-outline" id="signOutBtn">Log out</button><button class="btn btn-outline" id="deleteAccountBtn">Delete account</button></div>`;
  document.querySelectorAll("[data-profile-tab]").forEach(b=>b.addEventListener("click",()=>{profileTab=b.dataset.profileTab;renderProfile();}));
  $("editDonor").addEventListener("click",openDonorEditor);
  $("profileRequest").addEventListener("click",()=>{closeModal("profileModal");openModal("requestModal");});
  $("signOutBtn").addEventListener("click",signOut);
  $("deleteAccountBtn").addEventListener("click",async()=>{
    if(!window.confirm("Permanently delete your account, donor profile, requests, and activity? This cannot be undone."))return;
    const button=$("deleteAccountBtn");
    button.disabled=true;
    try{
      const {data,error}=await sb.functions.invoke("delete-account",{body:{}});
      if(error)throw error;
      await sb.auth.signOut({scope:"local"});
      currentUser=null;currentProfile=null;profileLoadError=null;updateNav();closeModal("profileModal");await loadData();
      showToast(data?.photoCleanupWarning
        ? "Your account was deleted, but its profile photo could not be removed. Please contact support."
        : "Your account and associated data were deleted.");
    }catch(error){showToast(`Could not delete account: ${error.message||"Please try again."}`);button.disabled=false;}
  });
  const panel=$("profilePanel");
  if(profileTab==="personal"){
    panel.innerHTML=`<div class="profile-panel"><h3>Personal profile</h3><div class="profile-row"><span>Full name</span><strong>${escapeHtml(currentProfile?.full_name||"Not provided")}</strong></div><div class="profile-row"><span>Email</span><strong>${escapeHtml(currentUser.email||"")}</strong></div><div class="profile-row"><span>Account created</span><strong>${escapeHtml(dateText(currentUser.created_at))}</strong></div><p class="donor-note" style="margin-top:12px">This is your personal account. Your donor profile is separate and optional.</p></div>`;
  }else if(profileTab==="donor"){
    panel.innerHTML=myDonor?`<div class="profile-panel">${avatarMarkup(myDonor)}<h3>Blood donor profile</h3><div class="profile-row"><span>Public display name</span><strong>${escapeHtml(myDonor.display_name||"Community donor")}</strong></div><div class="profile-row"><span>Blood group</span><strong>${escapeHtml(myDonor.blood_group)}</strong></div><div class="profile-row"><span>Location</span><strong>${escapeHtml(myDonor.city||"Not provided")}</strong></div><div class="profile-row"><span>Contact visibility</span><strong>${myDonor.share_phone&&myDonor.phone?"Shared with visitors":"Private"}</strong></div><div class="profile-row"><span>Matching request emails</span><strong>${myDonor.receive_request_emails?"Opted in":"Off"}</strong></div><div class="profile-row"><span>Availability</span><strong>${myDonor.available?"Available":"Unavailable"}</strong></div><div class="profile-row"><span>Review status</span><strong>${myDonor.reviewed?"Details reviewed by Lifeline":"Not reviewed"}</strong></div><button class="btn btn-outline" id="removeDonorProfile" type="button">Remove donor profile</button></div>`:`<div class="empty-state">You have not created a donor profile yet. Register only if you want to volunteer.</div>`;
    const removeDonorButton=$("removeDonorProfile");
    if(removeDonorButton)removeDonorButton.addEventListener("click",async()=>{
      if(!window.confirm("Remove your public donor listing and email-alert preferences? Your account and requests will remain."))return;
      removeDonorButton.disabled=true;
      try{
        const {error}=await sb.from("donors").delete().eq("user_id",currentUser.id);
        if(error)throw error;
        let photoCleanupFailed = false;
        if(myDonor.avatar_path){
          const {error:photoError}=await sb.storage.from("donor-avatars").remove([myDonor.avatar_path]);
          if(photoError){
            photoCleanupFailed = true;
            console.error("Donor profile removed, but its photo could not be deleted:",photoError);
          }
        }
        await loadData();await renderProfile();
        showToast(photoCleanupFailed?"Donor profile removed, but its photo could not be deleted. Please contact support.":"Your donor profile was removed.");
      }catch(error){
        showToast(`Could not remove donor profile: ${error.message||"Please try again."}`);
        removeDonorButton.disabled=false;
      }
    });
  }else{
    const entries=[...history].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    const otherEntries=entries.filter(entry=>!donorHistory.includes(entry));
    panel.innerHTML=`<div class="profile-panel"><h3>Donor activity</h3><p class="donor-note">Completed donations are not inferred by Lifeline. <a href="dashboard.html">Log donations and track offers in the dashboard</a>.</p>${renderHistoryEntries(donorHistory)}<h3>Other account activity</h3>${renderHistoryEntries(otherEntries)}<h3>Your requests</h3>${requestsError?`<div class="empty-state">Your requests could not be loaded.</div>`:myRequests.length?myRequests.map(r=>{const deadline=requestNeededBy(r);const expired=r.status==="open"&&deadline&&new Date(deadline).getTime()<=Date.now();const status=expired?"Expired":r.status||"open";return `<div class="history-item"><strong>${escapeHtml(r.patient_name||"Blood request")} · ${escapeHtml(r.blood_group)}</strong>${escapeHtml(r.hospital||"Location not specified")} · ${escapeHtml(status)}<div style="display:flex;gap:8px;margin-top:8px">${r.status==="open"&&!expired?`<a class="btn btn-outline btn-small" href="requests.html?edit=${encodeURIComponent(r.id)}#requestFormSection">Edit</a>`:""}${expired?`<button class="btn btn-primary btn-small" data-renew-request="${escapeHtml(r.id)}">Renew for 24 hours</button>`:r.status==="open"?`<button class="btn btn-outline btn-small" data-close-request="${escapeHtml(r.id)}">Close request</button>`:""}</div></div>`;}).join(""):`<div class="empty-state">You have not posted a request yet.</div>`}<a class="btn btn-outline" href="requests.html#my-requests">Manage all requests</a></div>`;
    panel.querySelectorAll("[data-renew-request]").forEach(button=>button.addEventListener("click",async()=>{
      try{
        const id=button.dataset.renewRequest,needed_by=new Date(Date.now()+24*3600000).toISOString();
        const {error}=await sb.from("blood_requests").update({status:"open",needed_by}).eq("id",id).eq("user_id",currentUser.id);if(error)throw error;
        await loadData();await renderProfile();showToast("Request renewed for 24 hours.");
      }catch(error){showToast(`Could not renew request: ${error.message}`);}
    }));
    panel.querySelectorAll("[data-close-request]").forEach(button=>button.addEventListener("click",async()=>{
      try{
        const {error}=await sb.from("blood_requests").update({status:"cancelled"}).eq("id",button.dataset.closeRequest).eq("user_id",currentUser.id);if(error)throw error;
        await renderProfile();showToast("Your request was closed.");
      }catch(error){showToast(`Could not close request: ${error.message}`);}
    }));
  }
}
function confirmationTarget(){
  const url=new URL(config.recoveryUrl || "./",location.href);
  const params=new URLSearchParams(location.search);
  const request=params.get("request");
  const next=params.get("next")||$("authIntent").value;
  if(request && /^[0-9a-f-]{36}$/i.test(request))url.searchParams.set("request",request);
  else if(["dashboard","request","donor","both","post","manage","sos","map","journey"].includes(next))url.searchParams.set("next",next);
  return url.href;
}
function resumeIntent(){
  const next=new URLSearchParams(location.search).get("next")||$("authIntent").value;
  if(!currentUser||!["donor","request","both"].includes(next))return false;
  $("authIntent").value="dashboard";
  history.replaceState(null,"",location.pathname);
  if(next==="request")openModal("requestModal");
  else {
    openDonorEditor();
    $("donorForm").dataset.requestAfterSave=String(next==="both");
  }
  return true;
}
function returnAfterLogin(submitted=false){
  if(recoveryUserId)return false;
  if(!submitted && !["#login","#join",""].includes(location.hash))return false;
  const params=new URLSearchParams(location.search);
  const id=params.get("request");
  if(id && /^[0-9a-f-]{36}$/i.test(id))location.replace(requestLink(id));
  else if(["sos","map","journey"].includes(params.get("next")))location.replace("response.html#"+params.get("next"));
  else if(params.get("next")==="dashboard")location.replace("dashboard.html");
  else if(params.get("next")==="post")location.replace("requests.html#requestFormSection");
  else if(params.get("next")==="manage")location.replace("requests.html#my-requests");
  else return false;
  return true;
}
async function init(){
  await refreshSession();
  window.LifelineUI?.connect(sb,{openProfile,signOut});
  if(currentUser && returnAfterLogin())return;
  refreshWhileVisible(loadData);
  await loadData();
  if(recoveryUserId||resumeIntent())return;
  const sharedDonor=new URLSearchParams(location.search).get("donor");
  if(sharedDonor){
    if(donors.some(d=>d.id===sharedDonor))showDonorProfile(sharedDonor);
    else showToast("This donor listing is unavailable.");
  }else if(location.hash==="#profile"||location.hash==="#email-preferences"){
    await openProfile();
    if(location.hash==="#email-preferences"){profileTab="donor";await renderProfile();}
  }
  else if(location.hash==="#request"){
    if(currentUser)openModal("requestModal");
    else setAuthMode("signup","request");
  }else if(location.hash==="#login"&&!currentUser)setAuthMode("login");
  else if(location.hash==="#join"&&!currentUser)setAuthMode("signup");

}
init().catch(error=>{
  console.error("Lifeline could not finish loading:",error);
  $("donorCount").textContent="Could not load donor profiles.";
  for(const id of ["donorGrid","requestGrid"]){
    $(id).innerHTML='<div class="empty-state">Unable to load listings. Check your connection and try again.<div class="empty-actions"><button class="btn btn-outline btn-small" type="button">Reload page</button></div></div>';
    $(id).querySelector("button").onclick=()=>location.reload();
  }
  $("statDonors").textContent="—";$("statRequests").textContent="—";
  showToast("Could not load Lifeline data. Check your cloud setup.");
});
