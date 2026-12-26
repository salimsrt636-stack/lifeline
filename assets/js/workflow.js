function validContactNumber(phone) {
  const digits = phone.replace(/\D/g, "").length;
  return !phone || (/^\+?[0-9 ().-]+$/.test(phone) && digits >= 7 && digits <= 15);
}

async function saveBloodRequest(client, form, requestId = null, onPublished = null) {
  const field = name => form.querySelector("#request" + name);
  const value = name => field(name).value.trim();
  const phone = value("Phone");
  if (!value("Name") || !value("City") || !value("Location")) {
    throw Error("Enter the requester name, hospital and city.");
  }
  if (!validContactNumber(phone)) throw Error("Enter a valid mobile number with 7 to 15 digits, or leave it blank.");
  if (field("SharePhone").checked && !phone) throw Error("Enter a phone number before consenting to share it.");
  const {data:id,error} = await client.rpc("save_blood_request", {
    p_id:requestId, p_name:value("Name"), p_blood:value("Blood"),
    p_hospital:value("Location"), p_city:value("City"), p_units:Number(value("Units")),
    p_hours:Number(value("Urgency")), p_emergency:field("Emergency").checked,
    p_details:value("Details"), p_phone:phone || null, p_share:field("SharePhone").checked
  });
  if (error?.code === "PGRST202") throw Error("Request saving needs the latest supabase/dashboard.sql. Contact the site administrator.");
  if (error) throw error;
  if (requestId) return "Request updated. No new email alerts were sent.";
  onPublished?.(id);
  if(field("Emergency").checked || Number(value("Urgency"))<=2){
    try { await client.rpc("advance_sos",{p_request:id}); }
    catch { /* Scheduled retries are independent of the email dispatch. */ }
  }
  try {
    const result = await client.functions.invoke("notify-blood-request", {body:{requestId:id}});
    if (!result.error && result.data) {
      const {sent,message} = result.data;
      return "Request published. " + (sent ? sent+" matching donor(s) emailed." : message || "No email alerts sent.");
    }
  } catch {
    // The transaction already committed. Do not ask the requester to repost.
  }
  return "Request published. Email alerts could not be confirmed.";
}

// A saved offer stays actionable even when the optional email service is offline.
async function submitHelpOffer(client, requestId) {
  const { data: created, error } = await client.rpc("offer_help", { p_request: requestId });
  if (error) throw error;
  if (!created) return "You already offered help. Check My offers in your dashboard.";
  try {
    const result = await client.functions.invoke("notify-request-owner", { body: { requestId } });
    if (!result.error && result.data?.sent) return "Offer saved and emailed to the requester.";
  } catch {
    // The requester still has an in-app notification.
  }
  return "Offer saved in the requester’s dashboard. Email delivery was not confirmed.";
}

// Poll public views so private base-table rows never need to be broadcast.
function refreshWhileVisible(refresh) {
  let running = false;
  async function tick() {
    if (document.hidden || running) return;
    running = true;
    try { await refresh(); }
    catch (error) { console.warn("Automatic refresh failed", error.message); }
    finally { running = false; }
  }
  setInterval(tick, 30000);
  document.addEventListener("visibilitychange", tick);
}
function requestLink(id) {
  const url = new URL("requests.html", location.href);
  url.searchParams.set("request",id);
  return url.href;
}

function bindRequestSharing(container, lookup) {
  container.addEventListener("click", async event => {
    const card = event.target.closest("[data-whatsapp]");
    if(card){
      const data=requestCardData(lookup?.(card.dataset.whatsapp));
      if(data)showRequestCard(data);
      else {card.disabled=true;card.textContent="Request unavailable";}
      return;
    }
    const button = event.target.closest("[data-share-request]");
    if (!button) return;
    const url = requestLink(button.dataset.shareRequest);
    try {
      if (navigator.share) {
        await navigator.share({title:"Lifeline blood request",url});
        return;
      }
      await navigator.clipboard.writeText(url);
      button.textContent = "Link copied";
      setTimeout(() => {button.textContent = "Share request";},2500);
    } catch (error) {
      if (error.name !== "AbortError") window.prompt("Copy this request link",url);
    }
  });
}

// Only fields from the public listing are included. Never share private contact fields.
function requestCardData(request) {
  if (!request) return null;
  if (request.status && String(request.status).toLowerCase() !== "open") return null;
  const createdAt = Date.parse(request.created_at || request.createdAt);
  const deadlineValue = request.needed_by || request.neededBy ||
    (Number.isFinite(createdAt) ? new Date(createdAt + 24 * 3600000).toISOString() : null);
  const deadline = Date.parse(deadlineValue);
  if (!Number.isFinite(deadline) || deadline <= Date.now()) return null;
  const group = request.blood_group || request.blood;
  const units = Number(request.units);
  if (!/^(A|B|AB|O)[+-]$/.test(group) || !Number.isInteger(units) || units < 1) return null;
  const city = String(request.city || "").replace(/[\d@:/\r\n]/g, " ").trim().slice(0,55);
  const url = new URL("requests.html", window.LIFELINE_SUPABASE_CONFIG?.recoveryUrl || location.href);
  url.searchParams.set("request", request.id);
  const urgent = request.emergency || deadline - Date.now() <= 7200000;
  const title = urgent ? "Urgent blood request" : "Blood request";
  const when = new Date(deadline).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})+" ("+Intl.DateTimeFormat().resolvedOptions().timeZone+")";
  const details = units+" unit"+(units===1?"":"s")+(city?" · "+city:"");
  const text = ["Lifeline · "+title, group+" · "+details,"Needed by "+when,"Check status and offer help:",url.href].join("\n");
  return {group,title,details,when,text,url:url.href,deadline};
}

function showRequestCard(data) {
  const dialog=document.createElement("dialog");
  dialog.className="report-dialog share-dialog";
  dialog.setAttribute("aria-label","Share blood request");
  dialog.innerHTML=`<form method="dialog"><button class="btn btn-outline btn-small">Close</button></form>
    <h2>Share request</h2>
    <canvas width="960" height="680" aria-label="Blood request card"></canvas>
    <p class="form-hint">WhatsApp opens with a message and link. To send the image, share or download the card. Check the link for current status.</p>
    <div class="share-actions"><a class="btn btn-primary" target="_blank" rel="noopener noreferrer">WhatsApp</a>
    <a class="btn btn-outline" download="lifeline-request.png">Download card</a>
    <button class="btn btn-outline" type="button" hidden>Share image</button></div>
    <p role="status"></p>`;
  document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  const canvas=dialog.querySelector("canvas");
  canvas.setAttribute("aria-label",data.text);
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#fff5f6";ctx.fillRect(0,0,960,680);
  ctx.fillStyle="#a81734";ctx.fillRect(0,0,960,128);
  function line(text,x,y,size,width,color="#202632"){
    ctx.fillStyle=color;ctx.font="bold "+size+"px sans-serif";ctx.fillText(text,x,y,width);
  }
  line("♥  Lifeline",44,84,57,355,"white");
  line(data.title,430,80,40,490,"white");
  line(data.group,44,324,174,470,"#b91c32");
  line(data.details,46,408,44,525);
  line("Needed by",46,485,30,520,"#596174");
  line(data.when,46,536,32,538);
  if(window.qrcode){
    const code=window.qrcode(0,"M");code.addData(data.url);code.make();
    const count=code.getModuleCount(),size=Math.floor(340/(count+8));
    const origin=770-Math.floor(count*size/2);
    ctx.fillStyle="white";ctx.fillRect(596,168,348,348);
    ctx.fillStyle="#111";
    for(let r=0;r<count;r++)for(let c=0;c<count;c++)if(code.isDark(r,c))ctx.fillRect(origin+c*size,342-Math.floor(count*size/2)+r*size,size,size);
    line("Scan for live status",626,552,30,298);
  }
  line("Check availability before travelling. Share only while open.",46,636,29,870,"#75122a");
  const [whatsapp,download]=dialog.querySelectorAll(".share-actions a");
  whatsapp.href="https://wa.me/?text="+encodeURIComponent(data.text);
  download.href=canvas.toDataURL("image/png");
  const send=dialog.querySelector(".share-actions button");
  const note=dialog.querySelector('[role="status"]');
  dialog.querySelector(".share-actions").addEventListener("click",e=>{
    if(Date.now()>=data.deadline){e.preventDefault();e.stopPropagation();note.textContent="This request has expired.";}
  },true);
  if(navigator.canShare && navigator.share && canvas.toBlob)canvas.toBlob(blob=>{
    if(!blob)return;
    const files=[new File([blob],"lifeline-request.png",{type:"image/png"})];
    if(!navigator.canShare({files}))return;
    send.hidden=false;
    send.onclick=async()=>{
      try{await navigator.share({files,text:data.text});}
      catch(e){if(e.name!=="AbortError")note.textContent="Download the card to share it manually.";}
    };
  });
  dialog.showModal();
}
