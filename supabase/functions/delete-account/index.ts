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

  const authorization = request.headers.get("Authorization");
  if (!authorization) return Response.json({ error: "Sign-in is required." }, { status: 401, headers: corsHeaders });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return Response.json({ error: "Account deletion is not configured." }, { status: 503, headers: corsHeaders });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } }
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return Response.json({ error: "Sign-in is required." }, { status: 401, headers: corsHeaders });

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("Could not delete Lifeline account:", user.id, error);
    return Response.json({ error: "Could not delete the account. Please try again later." }, { status: 500, headers: corsHeaders });
  }

  let photoCleanupWarning = false;
  const avatarStorage = admin.storage.from("donor-avatars");
  const avatarPaths: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data: files, error: listError } = await avatarStorage.list(user.id, { limit: 100, offset });
    if (listError) {
      console.error("Account deleted, but donor photos could not be listed for cleanup:", user.id, listError);
      photoCleanupWarning = true;
      break;
    }
    avatarPaths.push(...(files || []).filter(file => file.id && file.name).map(file => `${user.id}/${file.name}`));
    if (!files || files.length < 100) break;
  }
  if (avatarPaths.length) {
    const { error: removeError } = await avatarStorage.remove(avatarPaths);
    if (removeError) {
      console.error("Account deleted, but donor photos could not be removed:", user.id, removeError);
      photoCleanupWarning = true;
    }
  }
  return Response.json({ deleted: true, photoCleanupWarning }, { headers: corsHeaders });
});
