import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Called only by the inbox INSERT webhook. Never send message bodies to devices.
Deno.serve(async (request:Request)=>{
  const env=(name:string)=>Deno.env.get(name)||"";
  // Only the public application server key is needed by browsers.
  if(request.method==="GET"){
    const configured=["VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY","VAPID_SUBJECT","PUSH_HOOK_SECRET"].every(k=>!!env(k));
    return Response.json({publicKey:configured?env("VAPID_PUBLIC_KEY"):""},
      {headers:{"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"}});
  }
  const secret=env("PUSH_HOOK_SECRET");
  if(!secret||request.method!=="POST"||request.headers.get("x-lifeline-hook")!==secret)
    return new Response("Unauthorized",{status:401});
  const payload=await request.json().catch(()=>null);
  if(payload?.type!=="INSERT"||payload?.schema!=="public"||payload?.table!=="inbox"||!payload.record?.id)
    return new Response("Invalid event",{status:400});
  const admin=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"));
  const {data:entry}=await admin.from("inbox").select("user_id").eq("id",payload.record.id).maybeSingle();
  if(!entry)return new Response("Ignored");
  const {data,error}=await admin.from("push_devices").select("endpoint,subscription").eq("user_id",entry.user_id);
  if(error)return new Response("Device lookup failed",{status:500});
  const vapidDetails={subject:env("VAPID_SUBJECT"),publicKey:env("VAPID_PUBLIC_KEY"),privateKey:env("VAPID_PRIVATE_KEY")};
  let failed=0;
  async function deliver(device:{endpoint:string;subscription:Record<string,unknown>}){
    try{
      const dest=new URL(device.endpoint);
      if(dest.protocol!=="https:"||dest.port||dest.username||dest.password||
        !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*notify\.windows\.com)$/.test(dest.hostname))return;
      const push=webpush.generateRequestDetails({...device.subscription,endpoint:device.endpoint},"update",{vapidDetails,TTL:120});
      const result=await fetch(dest,{method:"POST",headers:push.headers,body:push.body,redirect:"error",signal:AbortSignal.timeout(7000)});
      if([404,410].includes(result.status))await admin.from("push_devices").delete().eq("endpoint",device.endpoint);
      else if(!result.ok)failed++;
      await result.body?.cancel();
    }catch{failed++;}
  }
  // Bound simultaneous outgoing requests for accounts with multiple devices.
  for(let i=0;i<(data?.length||0);i+=4){
    await Promise.all((data||[]).slice(i,i+4).map(deliver));
  }
  return Response.json({failed},{status:failed?502:200});
});
