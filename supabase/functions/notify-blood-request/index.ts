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
  const siteUrl = Deno.env.get("SITE_URL");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !resendApiKey || !fromEmail || !siteUrl) {
    return Response.json({ error: "Email notification service is not configured." }, { status: 503, headers: corsHeaders });
  }
  try {
    const parsedSiteUrl = new URL(siteUrl);
    if (!["https:", "http:"].includes(parsedSiteUrl.protocol)) throw new Error("Invalid site URL protocol.");
  } catch {
    return Response.json({ error: "Email notification site URL is invalid." }, { status: 503, headers: corsHeaders });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) return Response.json({ error: "Sign-in is required." }, { status: 401, headers: corsHeaders });
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign-in is required." }, { status: 401, headers: corsHeaders });

  let requestId: string;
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
    .select("id,user_id,blood_group,hospital,city,units,needed_by,emergency,status,created_at")
    .eq("id", requestId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (requestError) return Response.json({ error: "Could not verify the request." }, { status: 500, headers: corsHeaders });
  const deadline = bloodRequest?.needed_by || (bloodRequest?.created_at
    ? new Date(new Date(bloodRequest.created_at).getTime() + 24 * 60 * 60 * 1000).toISOString()
    : null);
  if (!bloodRequest || bloodRequest.status !== "open" || (deadline && new Date(deadline).getTime() <= Date.now())) {
    return Response.json({ error: "Request not found or no longer open." }, { status: 404, headers: corsHeaders });
  }

  const { count: recentDispatches, error: rateError } = await admin.from("notification_dispatches")
    .select("request_id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("attempted_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (rateError) return Response.json({ error: "Could not check notification rate limits." }, { status: 500, headers: corsHeaders });
  if ((recentDispatches || 0) >= 5) {
    return Response.json({ error: "Email alerts are limited to five blood requests per account each hour." }, { status: 429, headers: corsHeaders });
  }

  const { error: dispatchError } = await admin.from("notification_dispatches").insert({ request_id: requestId, user_id: user.id });
  if (dispatchError?.code === "23505") {
    return Response.json({ sent: 0, message: "Email notifications for this request were already attempted." }, { headers: corsHeaders });
  }
  if (dispatchError) {
    return Response.json({ error: "Could not record the notification attempt." }, { status: 500, headers: corsHeaders });
  }

  const { data: matchingDonors, error: donorsError } = await admin
    .from("donors")
    .select("user_id,city")
    .eq("blood_group", bloodRequest.blood_group)
    .eq("available", true)
    .eq("receive_request_emails", true)
    .neq("user_id", user.id)
    .limit(500);
  if (donorsError) {
    await admin.from("notification_dispatches").update({ status: "failed" }).eq("request_id", requestId);
    return Response.json({ error: "Could not find matching opted-in donors." }, { status: 500, headers: corsHeaders });
  }
  const cityKey = (city: string) => city.split(",")[0].trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const localDonors = (matchingDonors || []).filter(donor => cityKey(donor.city || "") === cityKey(bloodRequest.city));
  if (!localDonors.length) {
    await admin.from("notification_dispatches").update({ status: "no_recipients" }).eq("request_id", requestId);
    return Response.json({ sent: 0, message: "No available donors in this city have opted in to email alerts." }, { headers: corsHeaders });
  }

  const donorIds = localDonors.map(donor => donor.user_id);
  const { data: profiles, error: profilesError } = await admin
    .from("profiles")
    .select("id,email")
    .in("id", donorIds)
    .not("email", "is", null);
  if (profilesError) {
    await admin.from("notification_dispatches").update({ status: "failed" }).eq("request_id", requestId);
    return Response.json({ error: "Could not load opted-in donor email addresses." }, { status: 500, headers: corsHeaders });
  }
  if (!profiles?.length) {
    await admin.from("notification_dispatches").update({ status: "no_recipients" }).eq("request_id", requestId);
    return Response.json({ sent: 0, message: "No matching donor email addresses are available." }, { headers: corsHeaders });
  }

  const { data: privateContact, error: contactError } = await admin
    .from("request_contacts")
    .select("phone,share_phone")
    .eq("request_id", requestId)
    .maybeSingle();
  if (contactError) {
    await admin.from("notification_dispatches").update({ status: "failed" }).eq("request_id", requestId);
    return Response.json({ error: "Could not load the request contact preference." }, { status: 500, headers: corsHeaders });
  }

  const urgency = Math.max(1, Math.ceil((new Date(deadline || Date.now()).getTime() - Date.now()) / 3600000));
  const listingUrl = siteUrl ? `${siteUrl.replace(/\/$/, "")}/requests.html` : "";
  const profileUrl = siteUrl ? `${siteUrl.replace(/\/$/, "")}/index.html#email-preferences` : "";
  let sent = 0;
  const failures: string[] = [];

  for (const profile of profiles || []) {
    if (!profile.email) continue;
    const details = [
      `Blood group: ${bloodRequest.blood_group}`,
      `Needed within: ${urgency} hour(s)`,
      `Hospital: ${bloodRequest.hospital}, ${bloodRequest.city}`,
      `Units: ${bloodRequest.units}`,
      privateContact?.share_phone && privateContact.phone ? `Requester phone (shared with consent): ${privateContact.phone}` : ""
    ].filter(Boolean).join("\n");
    try {
      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [profile.email],
          subject: `${bloodRequest.emergency ? "URGENT " : ""}Blood request: ${bloodRequest.blood_group} needed in ${bloodRequest.city}`,
          text: `${bloodRequest.emergency ? "URGENT BLOOD REQUEST\n\n" : ""}A Lifeline request may match your donor profile.\n\n${details}\n\n${listingUrl ? `View requests: ${listingUrl}\n\n` : ""}${profileUrl ? `Manage or turn off matching request emails (sign-in required): ${profileUrl}\n\n` : ""}You received this because you opted in to matching request emails.`
        })
      });
      if (emailResponse.ok) sent += 1;
      else failures.push(profile.id);
    } catch (error) {
      console.error("Email notification request failed for donor profile ID:", profile.id, error);
      failures.push(profile.id);
    }
  }

  if (failures.length) {
    console.error("Email notification delivery failed for donor profile IDs:", failures);
    await admin.from("notification_dispatches")
      .update({ status: sent ? "partial" : "failed", recipient_count: sent })
      .eq("request_id", requestId);
    return Response.json({ sent, error: "Some email alerts could not be delivered." }, { status: 502, headers: corsHeaders });
  }
  await admin.from("notification_dispatches").update({ status: "sent", recipient_count: sent }).eq("request_id", requestId);
  return Response.json({ sent }, { headers: corsHeaders });
});
