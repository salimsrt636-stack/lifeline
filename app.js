/* Lifeline — Supabase-backed app.
   Never put a service_role key in browser code. */
const config = window.LIFELINE_SUPABASE_CONFIG;
const hasSupabaseConfig = Boolean(config?.url && config?.anonKey && window.supabase);
const sb = hasSupabaseConfig ? window.supabase.createClient(config.url, config.anonKey) : null;

const $ = (id) => document.getElementById(id);
let currentUser = null;
let currentProfile = null;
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
function isValidOptionalPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 0 || (digits.length >= 7 && digits.length <= 15);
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
["navSignup","heroDonate","ctaJoin"].forEach(id=>$(id).addEventListener("click",()=>currentUser?openDonorEditor():setAuthMode("signup")));
$("heroRequest").addEventListener("click",()=>currentUser?openModal("requestModal"):setAuthMode("signup"));
$("newRequestBtn").addEventListener("click",()=>currentUser?openModal("requestModal"):setAuthMode("signup"));
$("navProfile").addEventListener("click",openProfile);
document.querySelectorAll("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>setAuthMode(b.dataset.authMode)));
function setAuthMode(mode) {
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

$("passwordResetButton").addEventListener("click",()=>{
  $("recoveryEmailWrap").classList.remove("hidden");
  $("recoveryPasswordWrap").classList.add("hidden");
  $("recoveryEmail").required=true;
  $("recoveryPassword").required=false;
  $("recoveryTitle").textContent="Reset your password";
  $("recoveryIntro").textContent="We will email you a secure password reset link.";
  $("recoverySubmit").textContent="Send reset link";
  $("recoveryMessage").textContent="";
  $("recoveryForm").dataset.mode="request";
  $("recoveryDialog").showModal();
});
$("resendConfirmationButton").addEventListener("click",async()=>{
  if(!sb){setMessage("authMessage","Supabase is not configured. Add the project URL and publishable key before using accounts.");return;}
  const email=$("authEmail").value.trim().toLowerCase();
  if(!email.includes("@")){setMessage("authMessage","Confirmation email can only be resent to an email address. Phone accounts must be verified through Supabase phone authentication.");$("authEmail").focus();return;}
  $("resendConfirmationButton").disabled=true;
  try{
    const {error}=await sb.auth.resend({type:"signup",email});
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
  $("recoveryMessage").textContent="Please wait…";
  try{
    if($("recoveryForm").dataset.mode==="update"){
      const {error}=await sb.auth.updateUser({password:$("recoveryPassword").value});
      if(error)throw error;
      $("recoveryDialog").close();
      history.replaceState(null,"",location.pathname+location.search);
      showToast("Your password has been updated.");
    }else{
      const email=$("recoveryEmail").value.trim().toLowerCase();
      const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:`${location.origin}${location.pathname}#reset-password`});
      if(error)throw error;
      $("recoveryMessage").textContent="If that account exists, a password reset link has been sent.";
      $("recoveryMessage").classList.add("success");
    }
  }catch(error){$("recoveryMessage").textContent=error.message||"Could not complete password reset.";}
  finally{submit.disabled=false;}
});

async function refreshSession() {
  if (!sb) throw new Error("Supabase is not configured. Add the project URL and publishable key to supabase-config.js.");
  const {data:{session},error}=await sb.auth.getSession();
  if(error)throw error;
  currentUser=session?.user||null;
  if(currentUser) await loadCurrentProfile();
  sb.auth.onAuthStateChange((_event,session)=>{
    currentUser=session?.user||null;
    loadCurrentProfile().then(()=>{updateNav();loadData();}).catch(error=>{
      console.error("Could not refresh Lifeline account data:",error);
      showToast("Could not refresh your account data.");
    });
  });
  updateNav();
}
function updateNav() {
  $("navLogin").classList.toggle("hidden",!!currentUser);
  $("navSignup").classList.toggle("hidden",!!currentUser);
  $("navProfile").classList.toggle("hidden",!currentUser);
  if(currentUser){$("navProfile").textContent=(currentProfile?.full_name||currentUser.email||"U").trim().charAt(0).toUpperCase();}
}
async function loadCurrentProfile() {
  if(!currentUser){currentProfile=null;return;}
  const {data,error}=await sb.from("profiles").select("*").eq("id",currentUser.id).maybeSingle();
  if(error)throw error;
  currentProfile=data||{id:currentUser.id,full_name:currentUser.user_metadata?.full_name||"",email:currentUser.email};
}
$("authForm").addEventListener("submit",async e=>{
  e.preventDefault();const name=$("authName").value.trim(),email=$("authEmail").value.trim().toLowerCase(),password=$("authPassword").value;
  $("authSubmit").disabled=true;setMessage("authMessage","Please wait…");
  try {
    if(!sb)throw new Error("Supabase is not configured. Add the project URL and publishable key before creating an account.");
    if(authMode==="signup"){
      const {data,error}=await sb.auth.signUp({email,password,options:{data:{full_name:name}}});if(error)throw error;
      if(data.session){
        currentUser=data.user;
        await ensureProfile(name,email);
        await loadCurrentProfile();
        closeModal("authModal");
        showToast("Account created and you are now logged in.");
      }else{
        setMessage("authMessage","Supabase requires email confirmation before sign-in. To allow immediate login, turn off Confirm email in your Supabase project's Authentication settings.",true);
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
    updateNav();await loadData();
    if(currentUser&&location.hash==="#profile")await openProfile();
    else if(currentUser&&location.hash==="#request")openModal("requestModal");
  } catch(err){setMessage("authMessage",err.message||"Something went wrong.");}
  finally{$("authSubmit").disabled=false;}
});
async function ensureProfile(name,email){
  const {error}=await sb.from("profiles").upsert({id:currentUser.id,full_name:name,email},{onConflict:"id"});
  if(error)console.warn("Profile save:",error);
}
async function signOut() {
  const {error}=await sb.auth.signOut();
  if(error)throw error;
  currentUser=null;currentProfile=null;updateNav();closeModal("profileModal");await loadData();showToast("You have logged out.");
}

async function loadData(){
  if(!sb)throw new Error("Supabase is not configured. Add the project URL and publishable key to supabase-config.js.");
  const [d,r]=await Promise.all([
    sb.from("public_donors").select("id,display_name,avatar_path,avatar_key,blood_group,city,phone,share_phone,available,note,latitude,longitude,reviewed,created_at").order("created_at",{ascending:false}),
    sb.from("open_blood_requests").select("id,patient_name,blood_group,hospital,city,units,needed_by,emergency,details,status,reviewed,created_at").order("created_at",{ascending:false})
  ]);
  if(d.error)throw new Error(`Could not load donor listings: ${d.error.message}`);
  if(r.error)throw new Error(`Could not load open requests: ${r.error.message}`);
  donors=(d.data||[]).map(x=>({...x,user_id:null,full_name:x.display_name||"Lifeline donor"}));
  if(currentUser){
    const {data:ownDonor,error:ownDonorError}=await sb.from("donors")
      .select("id,user_id,display_name,avatar_path,avatar_key,blood_group,city,phone,share_phone,receive_request_emails,available,note,latitude,longitude,reviewed_at,created_at")
      .eq("user_id",currentUser.id).maybeSingle();
    if(ownDonorError)throw new Error(`Could not load your donor profile: ${ownDonorError.message}`);
    if(ownDonor){
      const index=donors.findIndex(donor=>donor.id===ownDonor.id);
      const own={...ownDonor,reviewed:Boolean(ownDonor.reviewed_at),full_name:ownDonor.display_name||"Lifeline donor"};
      if(index>=0)donors[index]=own;else donors.unshift(own);
    }
  }
  requests=r.data||[];
  renderDonors();renderRequests();$("statDonors").textContent=donors.length;$("statRequests").textContent=requests.length;
}
function renderDonors(){
  const q=$("donorSearch").value.trim().toLowerCase(),blood=$("bloodFilter").value,avail=$("availabilityFilter").value;
  let list=donors.filter(d=>(!blood||d.blood_group===blood)&&(!avail||String(d.available)===avail)&&(!q||`${d.full_name} ${d.city}`.toLowerCase().includes(q)));
  if(userCoords)list=list.map(d=>({...d,_distance:distanceKm(userCoords.lat,userCoords.lon,d.latitude==null||d.latitude===""?NaN:Number(d.latitude),d.longitude==null||d.longitude===""?NaN:Number(d.longitude))})).sort((a,b)=>a._distance-b._distance);
  $("donorCount").textContent=`${list.length} donor profile${list.length===1?"":"s"} found`;
  $("donorGrid").innerHTML=list.length?list.map(d=>`<article class="donor-card"><div class="donor-top">${avatarMarkup(d)}<div><h3 class="donor-name">${escapeHtml(d.full_name||"Lifeline donor")}</h3><div class="donor-location">⌖ ${escapeHtml(d.city||"Location not added")}${Number.isFinite(d._distance)?` · about ${Math.round(d._distance)} km away`:""}</div></div><div class="blood-badge">${escapeHtml(d.blood_group)}</div></div>${d.reviewed?'<span class="reviewed-badge">✓ Details reviewed</span>':""}<div class="donor-status ${d.available?"":"offline"}"><span>●</span>${d.available?"Available to donate":"Not available right now"}</div><p class="donor-note">${escapeHtml(d.note||"A community member willing to connect.")}</p><div class="donor-card-actions"><button class="btn btn-outline" data-donor-profile="${escapeHtml(d.id)}">View profile</button>${d.share_phone&&d.phone?`<a class="btn btn-primary" href="tel:${escapeHtml(d.phone)}">Contact donor</a>`:`<button class="btn btn-primary" data-contact="${escapeHtml(d.id)}">Request contact</button>`}<button class="btn btn-outline btn-small" data-report-kind="donor" data-report-id="${escapeHtml(d.id)}">Report</button></div></article>`).join(""):`<div class="empty-state">No donor profiles match those filters. Try another blood group or area.</div>`;
  document.querySelectorAll("[data-donor-profile]").forEach(b=>b.addEventListener("click",()=>showDonorProfile(b.dataset.donorProfile)));
  document.querySelectorAll("[data-contact]").forEach(b=>b.addEventListener("click",()=>contactDonor(b.dataset.contact)));
  document.querySelectorAll("[data-report-kind]").forEach(b=>b.addEventListener("click",()=>openReport(b.dataset.reportKind,b.dataset.reportId)));
}
function isUrgentRequest(request){const neededBy=requestNeededBy(request);return Boolean(request.emergency)||(neededBy&&new Date(neededBy).getTime()-Date.now()<=7200000);}
function renderRequests(){
  const activeRequests=requests.filter(r=>!requestNeededBy(r)||new Date(requestNeededBy(r)).getTime()>Date.now());
  $("requestGrid").innerHTML=activeRequests.length?activeRequests.map(r=>`<article class="request-card ${isUrgentRequest(r)?"emergency":""}"><div class="request-card-head"><span class="urgent-tag">${isUrgentRequest(r)?"🚨 EMERGENCY REQUEST":"OPEN REQUEST"}</span><span class="request-blood">${escapeHtml(r.blood_group)}</span></div><h3>${escapeHtml(r.patient_name||"Blood request")}</h3>${r.reviewed?'<span class="reviewed-badge">✓ Details reviewed</span>':""}<div class="request-place">⌖ ${escapeHtml(r.hospital||r.location||"Location not specified")}, ${escapeHtml(r.city||"")}</div><div class="request-meta"><span>🩸 ${Number(r.units)||1} unit(s) needed</span><span>◷ ${escapeHtml(neededByText(requestNeededBy(r)))}</span></div><button class="btn btn-outline" data-request="${escapeHtml(r.id)}">I may be able to help →</button><button class="btn btn-outline btn-small" data-report-kind="request" data-report-id="${escapeHtml(r.id)}">Report request</button></article>`).join(""):`<div class="empty-state">There are no open requests right now. If you need blood, you can post a request.</div>`;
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
  if(!isValidOptionalPhone(donorPhone)){setMessage("donorMessage","Enter a valid mobile number with 7 to 15 digits, or leave it blank.");return;}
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
    const {error}=await sb.from("donors").upsert(record,{onConflict:"user_id"});if(error)throw error;
    profileSaved = true;
    if (oldAvatarPath && oldAvatarPath !== avatarPath) {
      const {error:removeError} = await sb.storage.from("donor-avatars").remove([oldAvatarPath]);
      if (removeError) {
        oldPhotoCleanupFailed = true;
        console.error("Donor profile saved, but the previous photo could not be removed:", removeError);
      }
    }
    const {error:historyError}=await sb.from("activity_history").insert({user_id:currentUser.id,record_type:"donation",title:"Donor profile saved",details:`Registered as ${record.blood_group} donor in ${record.city}`});
    if(historyError)console.warn("History record:",historyError);
    setMessage("donorMessage",oldPhotoCleanupFailed?"Donor profile saved, but the previous photo could not be removed from storage.":"Donor profile saved.",true);
    selectedAvatarFile = null;
    releaseAvatarPreview();
    await loadData();showToast("Your donor profile is saved.");setTimeout(()=>closeModal("donorModal"),650);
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
  const urgencyHours=Number($("requestUrgency").value);
  const phone=$("requestPhone").value.trim();
  if(!isValidOptionalPhone(phone)){setMessage("requestMessage","Enter a valid mobile number with 7 to 15 digits, or leave it blank.");return;}
  if($("requestSharePhone").checked&&!phone){setMessage("requestMessage","Enter a phone number before consenting to share it.");return;}
  const record={user_id:currentUser.id,blood_group:$("requestBlood").value,hospital:$("requestLocation").value.trim(),city:$("requestCity").value.trim(),units:Number($("requestUnits").value),needed_by:new Date(Date.now()+urgencyHours*60*60*1000).toISOString(),emergency:$("requestEmergency").checked||urgencyHours<=2,details:$("requestDetails").value.trim()||null,status:"open"};
  let notificationStatus="Email notification service was not called.";
  let contactSaveError=false;
  try{
    const {data,error}=await sb.from("blood_requests").insert(record).select("id").single();if(error)throw error;
    const {error:contactError}=await sb.from("request_contacts").upsert({request_id:data.id,user_id:currentUser.id,patient_name:$("requestName").value.trim(),phone:phone||null,share_phone:$("requestSharePhone").checked},{onConflict:"request_id"});
    if(contactError){contactSaveError=true;console.error("Request published, but private contact details were not saved:",contactError);}
    const {error:historyError}=await sb.from("activity_history").insert({user_id:currentUser.id,record_type:"request",title:"Blood request published",details:`${record.blood_group} needed at ${record.hospital}`});
    if(historyError)console.warn("Request saved, but activity history was not recorded:",historyError);
    const {data:notificationData,error:notifyError}=await sb.functions.invoke("notify-blood-request",{body:{requestId:data.id}});
    if(notifyError){notificationStatus="Email alerts could not be sent. Contact Lifeline support if help is urgent.";console.warn("Request published, but matching donor email alerts were not sent:",notifyError);}
    else notificationStatus=notificationData?.sent?`${notificationData.sent} opted-in matching donor(s) emailed.`:notificationData?.message||"No matching donors have opted in to email alerts.";
    setMessage("requestMessage",contactSaveError?"Request published, but private contact details could not be saved. Edit the request to try again.":`Request published. ${notificationStatus}`,true);await loadData();showToast("Blood request published.");setTimeout(()=>closeModal("requestModal"),1200);
  }catch(err){setMessage("requestMessage",err.message||"Could not publish request.");}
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
  if(!currentUser){showToast("Create an account to record a contact request.");setAuthMode("signup");return;}
  try{
    const details=`Contact request for ${d.blood_group} donor in ${d.city}`;
    const {error}=await sb.from("activity_history").insert({user_id:currentUser.id,record_type:"contact",title:"Donor contact requested",details});if(error)throw error;
    showToast("Your interest was recorded in your history. The donor was not notified.");
  }catch(err){showToast(err.message||"Could not record request.");}
}
function showDonorProfile(id){
  const d=donors.find(x=>x.id===id);if(!d)return;
  $("profileContent").innerHTML=`<div class="profile-panel donor-public-profile">${avatarMarkup(d)}<h3>${escapeHtml(d.full_name||"Lifeline donor")}</h3><div class="profile-row"><span>Blood group</span><strong>${escapeHtml(d.blood_group)}</strong></div><div class="profile-row"><span>Location</span><strong>${escapeHtml(d.city||"Not provided")}</strong></div><div class="profile-row"><span>Availability</span><strong>${d.available?"Available":"Not available"}</strong></div><div class="profile-row"><span>Contact</span><strong>${d.share_phone&&d.phone?escapeHtml(d.phone):"Private — donor has not shared this number"}</strong></div><p class="donor-note">${escapeHtml(d.note||"No additional note.")}</p>${d.share_phone&&d.phone?`<a class="btn btn-primary btn-full" href="tel:${escapeHtml(d.phone)}">Contact donor</a>`:`<button class="btn btn-primary btn-full" id="profileContact">Record interest</button><p class="form-hint">This records your interest in your activity history; it does not notify the donor.</p>`}<button class="btn btn-outline btn-full" id="profileReportDonor">Report donor profile</button></div>`;
  const b=$("profileContact");if(b)b.addEventListener("click",()=>{closeModal("profileModal");contactDonor(id);});
  $("profileReportDonor").addEventListener("click",()=>openReport("donor",id));
  openModal("profileModal");
}
async function respondRequest(id){
  const r=requests.find(x=>x.id===id);if(!r)return;
  if(!currentUser){setAuthMode("signup");showToast("Create an account to record your offer to help.");return;}
  try{
    const details=`Offer to help with ${r.blood_group} request at ${r.hospital||r.location||r.city}`;
    const {data:notification,error:notifyError}=await sb.functions.invoke("notify-request-owner",{body:{requestId:id}});
    if(notifyError)throw new Error(`Your offer could not be emailed: ${notifyError.message}`);
    if(!notification?.sent)throw new Error(notification?.message||"Your offer was not sent.");
    showToast("Your offer was emailed to the request owner. They can reply using your shared donor contact details.");
  }catch(err){showToast(err.message||"Could not save offer.");}
}

async function openProfile(){
  if(!currentUser){setAuthMode("login");return;}
  await loadCurrentProfile();profileTab="personal";await renderProfile();openModal("profileModal");
}
async function getHistory(){
  const {data,error}=await sb.from("activity_history").select("*").eq("user_id",currentUser.id).order("created_at",{ascending:false}).limit(100);
  if(error)throw error;
  return data||[];
}
function exportDonorProfileCsv(donor){
  if(!currentUser||!donor||donor.user_id!==currentUser.id){
    showToast("Only your own donor profile can be exported.");
    return;
  }
  const fields=[
    ["Display name",donor.display_name],
    ["Blood group",donor.blood_group],
    ["City or area",donor.city],
    ["Contact mobile",donor.phone],
    ["Phone shared publicly",donor.share_phone],
    ["Matching email alerts",donor.receive_request_emails],
    ["Available",donor.available],
    ["Note",donor.note],
    ["Latitude",donor.latitude],
    ["Longitude",donor.longitude],
    ["Avatar choice",donor.avatar_key],
    ["Profile photo path",donor.avatar_path],
    ["Created at",donor.created_at]
  ];
  const csvCell=value=>{
    let text=value == null ? "" : String(value);
    if(/^[\s]*[=+\-@]/.test(text))text=`'${text}`;
    return `"${text.replace(/"/g,'""')}"`;
  };
  const csv=["Field,Value",...fields.map(([label,value])=>`${csvCell(label)},${csvCell(value)}`)].join("\r\n");
  const file=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(file);
  const link=document.createElement("a");
  link.href=url;
  link.download=`lifeline-donor-profile-${new Date().toISOString().slice(0,10)}.csv`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function renderProfile(){
  const myDonor=donors.find(d=>d.user_id===currentUser.id);
  const history=await getHistory();
  const donorHistory=history.filter(entry=>entry.record_type==="donation"||entry.record_type==="response");
  const renderHistoryEntries=entries=>entries.length
    ?entries.map(entry=>`<div class="history-item"><strong>${escapeHtml(entry.title||entry.record_type||"Activity")}</strong>${escapeHtml(entry.details||"")}<div class="donor-location">${escapeHtml(dateText(entry.created_at))}</div></div>`).join("")
    :`<div class="empty-state">No recorded activity yet.</div>`;
  let myRequests=[];
  const {data,error}=await sb.from("blood_requests").select("id,blood_group,hospital,city,units,needed_by,emergency,status,reviewed_at,created_at").eq("user_id",currentUser.id).order("created_at",{ascending:false});
  if(error)throw error;
  myRequests=data||[];
  if(myRequests.length){
    const {data:privateDetails,error:detailsError}=await sb.from("request_contacts").select("request_id,patient_name").eq("user_id",currentUser.id);
    if(detailsError)throw detailsError;
    const names=new Map((privateDetails||[]).map(item=>[item.request_id,item.patient_name]));
    myRequests=myRequests.map(request=>({...request,patient_name:names.get(request.id)||"Private requester"}));
  }
  $("profileTitle").textContent=`Hello, ${(currentProfile?.full_name||currentUser.email||"there").split(" ")[0]}`;
  $("profileContent").innerHTML=`<div class="profile-tabs"><button data-profile-tab="personal" class="${profileTab==="personal"?"active":""}">Personal profile</button><button data-profile-tab="donor" class="${profileTab==="donor"?"active":""}">Blood donor profile</button><button data-profile-tab="history" class="${profileTab==="history"?"active":""}">Donor history (${donorHistory.length})</button></div><div id="profilePanel"></div><div style="display:flex;gap:9px;flex-wrap:wrap;margin-top:15px"><button class="btn btn-primary" id="editDonor">${myDonor?"Edit donor profile":"Register as donor"}</button><button class="btn btn-outline" id="profileRequest">＋ New blood request</button><button class="btn btn-outline" id="signOutBtn">Log out</button><button class="btn btn-outline" id="deleteAccountBtn">Delete account and data</button></div>`;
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
      currentUser=null;currentProfile=null;updateNav();closeModal("profileModal");await loadData();
      showToast(data?.photoCleanupWarning
        ? "Your account was deleted, but its profile photo could not be removed. Please contact support."
        : "Your account and associated data were deleted.");
    }catch(error){showToast(`Could not delete account: ${error.message||"Please try again."}`);button.disabled=false;}
  });
  const panel=$("profilePanel");
  if(profileTab==="personal"){
    panel.innerHTML=`<div class="profile-panel"><h3>Personal profile</h3><div class="profile-row"><span>Full name</span><strong>${escapeHtml(currentProfile?.full_name||"Not provided")}</strong></div><div class="profile-row"><span>Email</span><strong>${escapeHtml(currentUser.email||"")}</strong></div><div class="profile-row"><span>Account created</span><strong>${escapeHtml(dateText(currentUser.created_at||currentUser.created_at))}</strong></div><p class="donor-note" style="margin-top:12px">This is your personal account. Your donor profile is separate and optional.</p></div>`;
  }else if(profileTab==="donor"){
    panel.innerHTML=myDonor?`<div class="profile-panel">${avatarMarkup(myDonor)}<h3>Blood donor profile</h3><div class="profile-row"><span>Public display name</span><strong>${escapeHtml(myDonor.display_name||"Community donor")}</strong></div><div class="profile-row"><span>Blood group</span><strong>${escapeHtml(myDonor.blood_group)}</strong></div><div class="profile-row"><span>Location</span><strong>${escapeHtml(myDonor.city||"Not provided")}</strong></div><div class="profile-row"><span>Contact visibility</span><strong>${myDonor.share_phone&&myDonor.phone?"Shared with visitors":"Private"}</strong></div><div class="profile-row"><span>Matching request emails</span><strong>${myDonor.receive_request_emails?"Opted in":"Off"}</strong></div><div class="profile-row"><span>Availability</span><strong>${myDonor.available?"Available":"Unavailable"}</strong></div><div class="profile-row"><span>Review status</span><strong>${myDonor.reviewed?"Details reviewed by Lifeline":"Not reviewed"}</strong></div><p class="form-hint">This CSV contains your donor profile, including your mobile number and location if saved. Keep the downloaded file private.</p><button class="btn btn-outline" id="exportDonorCsv" type="button">Download my donor profile CSV</button><button class="btn btn-outline" id="removeDonorProfile" type="button">Remove donor profile</button></div>`:`<div class="empty-state">You have not created a donor profile yet. Register only if you want to volunteer.</div>`;
    const exportDonorCsvButton=$("exportDonorCsv");
    if(exportDonorCsvButton)exportDonorCsvButton.addEventListener("click",()=>exportDonorProfileCsv(myDonor));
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
    const otherEntries=entries.filter(entry=>entry.record_type!=="donation"&&entry.record_type!=="response");
    panel.innerHTML=`<div class="profile-panel"><h3>Donor activity</h3><p class="donor-note">Donor profile saves and successfully emailed offers are recorded here automatically. Completed donations are not inferred by Lifeline; confirm them with the blood bank before recording them.</p>${renderHistoryEntries(donorHistory)}<h3>Other account activity</h3>${renderHistoryEntries(otherEntries)}<h3>Your requests</h3>${myRequests.length?myRequests.map(r=>{const deadline=requestNeededBy(r);const expired=r.status==="open"&&deadline&&new Date(deadline).getTime()<=Date.now();const status=expired?"Expired":r.status||"open";return `<div class="history-item"><strong>${escapeHtml(r.patient_name||"Blood request")} · ${escapeHtml(r.blood_group)}</strong>${escapeHtml(r.hospital||"Location not specified")} · ${escapeHtml(status)}<div style="display:flex;gap:8px;margin-top:8px">${r.status==="open"&&!expired?`<a class="btn btn-outline btn-small" href="requests.html?edit=${encodeURIComponent(r.id)}#requestFormSection">Edit</a>`:""}${expired?`<button class="btn btn-primary btn-small" data-renew-request="${escapeHtml(r.id)}">Renew for 24 hours</button>`:r.status==="open"?`<button class="btn btn-outline btn-small" data-close-request="${escapeHtml(r.id)}">Close request</button>`:""}</div></div>`;}).join(""):`<div class="empty-state">You have not posted a request yet.</div>`}<a class="btn btn-outline" href="requests.html#my-requests">Manage all requests</a></div>`;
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
async function init(){
  await refreshSession();
  await loadData();
  if(location.hash==="#profile"||location.hash==="#email-preferences"){
    await openProfile();
    if(location.hash==="#email-preferences"){profileTab="donor";await renderProfile();}
  }
  else if(location.hash==="#request"){
    if(currentUser)openModal("requestModal");
    else setAuthMode("signup");
  }else if(location.hash==="#login")setAuthMode("login");
  else if(location.hash==="#join")setAuthMode("signup");
  else if(location.hash==="#reset-password"||new URLSearchParams(location.hash.slice(1)).get("type")==="recovery"){
    $("recoveryEmailWrap").classList.add("hidden");
    $("recoveryPasswordWrap").classList.remove("hidden");
    $("recoveryEmail").required=false;
    $("recoveryPassword").required=true;
    $("recoveryTitle").textContent="Choose a new password";
    $("recoveryIntro").textContent="Enter a new password for your Lifeline account.";
    $("recoverySubmit").textContent="Update password";
    $("recoveryMessage").textContent="";
    $("recoveryForm").dataset.mode="update";
    $("recoveryDialog").showModal();
  }
}
init().catch(error=>{
  console.error("Lifeline could not finish loading:",error);
  $("donorCount").textContent="Could not load donor profiles.";
  $("donorGrid").innerHTML=`<div class="empty-state">${escapeHtml(error.message||"Lifeline data could not be loaded. Check Supabase setup and try again.")}</div>`;
  $("requestGrid").innerHTML=`<div class="empty-state">${escapeHtml(error.message||"Lifeline data could not be loaded. Check Supabase setup and try again.")}</div>`;
  $("statDonors").textContent="—";$("statRequests").textContent="—";
  showToast("Could not load Lifeline data. Check your cloud setup.");
});
