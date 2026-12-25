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

function bindRequestSharing(container) {
  container.addEventListener("click", async event => {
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
