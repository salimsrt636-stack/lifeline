import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("NOTIFICATION_FROM_EMAIL");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !resendApiKey || !fromEmail) {
    return Response.json({ error: "Email notification service is not configured." }, { status: 503, headers: corsHeaders });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) return Response.json({ error: "Sign-in is required." }, { status: 401, headers: corsHeaders });
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign-in is required." }, { status: 401, headers: corsHeaders });

  let requestId = "";
  try {
    const body = await request.json();
    requestId = typeof body.requestId === "string" ? body.requestId : "";
  } catch {
    return Response.json({ error: "A valid requestId is required." }, { status: 400, headers: corsHeaders });
  }
  if (!requestId) return Response.json({ error: "A valid requestId is required." }, { status: 400, headers: corsHeaders });

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: bloodRequest, error: requestError } = await admin
    .from("blood_requests")
    .select("id,user_id,blood_group,hospital,city,needed_by,status,created_at,moderation_hidden")
    .eq("id", requestId)
    .maybeSingle();
  if (requestError) return Response.json({ error: "Could not verify the request." }, { status: 500, headers: corsHeaders });
  const deadline = bloodRequest?.needed_by || (bloodRequest?.created_at
    ? new Date(new Date(bloodRequest.created_at).getTime() + 24 * 60 * 60 * 1000).toISOString()
    : null);
  if (!bloodRequest || bloodRequest.moderation_hidden || bloodRequest.status !== "open" || bloodRequest.user_id === user.id ||
    (deadline && new Date(deadline).getTime() <= Date.now())) {
    return Response.json({ error: "Request not found, expired, or unavailable for responses." }, { status: 404, headers: corsHeaders });
  }

  const {data: offer, error: offerError} = await admin.from("help_offers").select("id")
    .eq("request_id", requestId).eq("donor_id",user.id).eq("decision","pending").maybeSingle();
  if (offerError || !offer) return Response.json({error:"A pending offer is required."},{status:409,headers:corsHeaders});

  const { data: priorResponse, error: priorError } = await admin.from("request_responses")
    .select("status").eq("request_id", requestId).eq("responder_id", user.id).maybeSingle();
  if (priorError) return Response.json({ error: "Could not check your previous offer." }, { status: 500, headers: corsHeaders });
  if (priorResponse?.status === "sent" || priorResponse?.status === "sending") {
    return Response.json({ sent: false, message: "You already sent an offer for this request." }, { headers: corsHeaders });
  }

  const { count: recentResponses, error: rateError } = await admin.from("request_responses")
    .select("request_id", { count: "exact", head: true })
    .eq("responder_id", user.id)
    .gte("attempted_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (rateError) return Response.json({ error: "Could not check response limits." }, { status: 500, headers: corsHeaders });
  if ((recentResponses || 0) >= 5) {
    return Response.json({ error: "Offers are limited to five request owners per account each hour." }, { status: 429, headers: corsHeaders });
  }

  const responseRow = {request_id: requestId, responder_id: user.id, requester_id: bloodRequest.user_id, attempted_at: new Date().toISOString(), status: "sending"};
  const { error: responseError } = priorResponse
    ? await admin.from("request_responses").update(responseRow).eq("request_id", requestId).eq("responder_id", user.id)
    : await admin.from("request_responses").insert(responseRow);
  if (responseError?.code === "23505") {
    return Response.json({ sent: false, message: "You already sent an offer for this request." }, { headers: corsHeaders });
  }
  if (responseError) return Response.json({ error: "Could not record your offer." }, { status: 500, headers: corsHeaders });

  const {data: owner, error: requesterError} = await admin.auth.admin.getUserById(bloodRequest.user_id);
  const requester = owner?.user;
  if (requesterError) {
    await admin.from("request_responses").update({ status: "failed" }).eq("request_id", requestId).eq("responder_id", user.id);
    return Response.json({ error: "Could not load account details for this response." }, { status: 500, headers: corsHeaders });
  }
  if (!requester?.email || !requester.email_confirmed_at) {
    await admin.from("request_responses").update({ status: "failed" }).eq("request_id", requestId).eq("responder_id", user.id);
    return Response.json({ error: "The request owner does not have a notification email on file." }, { status: 409, headers: corsHeaders });
  }

  const { data: donor, error: donorError } = await admin.from("donors")
    .select("display_name,phone,share_phone").eq("moderation_hidden",false)
    .eq("user_id", user.id)
    .maybeSingle();
  if (donorError) {
    await admin.from("request_responses").update({ status: "failed" }).eq("request_id", requestId).eq("responder_id", user.id);
    return Response.json({ error: "Could not load your donor contact preference." }, { status: 500, headers: corsHeaders });
  }

  const responderName = donor?.display_name?.trim() || "A Lifeline community member";
  const details = [
    `${responderName} may be able to help with your ${bloodRequest.blood_group} blood request.`,
    `Hospital: ${bloodRequest.hospital}, ${bloodRequest.city}`,
    donor?.share_phone && donor.phone ? `They chose to share this contact number: ${donor.phone}` : "They have not chosen to share a phone number. Accept their offer in your dashboard to start private chat."
  ].join("\n\n");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: [requester.email],
        subject: `Someone may be able to help with your ${bloodRequest.blood_group} blood request`,
        text: `${details}\n\nPlease verify all details directly with the donor and hospital. Lifeline is not an emergency service.`
      })
    });
    if (!response.ok) {
      await admin.from("request_responses").update({ status: "failed" }).eq("request_id", requestId).eq("responder_id", user.id);
      return Response.json({ error: "The request owner could not be emailed. Please try later." }, { status: 502, headers: corsHeaders });
    }
  } catch (error) {
    console.error("Could not email request owner for request:", requestId, error);
    await admin.from("request_responses").update({ status: "failed" }).eq("request_id", requestId).eq("responder_id", user.id);
    return Response.json({ error: "The request owner could not be emailed. Please try later." }, { status: 502, headers: corsHeaders });
  }

  const { error: updateError } = await admin.from("request_responses")
    .update({ status: "sent" }).eq("request_id", requestId).eq("responder_id", user.id);
  if (updateError) console.error("Email sent but response status was not updated for request:", requestId, updateError);
  const { error: historyError } = await admin.from("activity_history").insert({
    user_id: user.id,
    record_type: "response",
    title: "Offer to help emailed",
    details: `${bloodRequest.blood_group} request at ${bloodRequest.hospital}, ${bloodRequest.city}`
  });
  if (historyError) console.error("Offer was emailed but responder history was not recorded:", requestId, historyError);
  return Response.json({ sent: true }, { headers: corsHeaders });
});
