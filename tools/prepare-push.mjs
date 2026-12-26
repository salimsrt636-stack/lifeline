// Run locally. Keep the generated secrets outside the repository and hosting directory.
import {generateKeyPairSync,randomBytes} from "node:crypto";
import {homedir} from "node:os";
import {join} from "node:path";
import {mkdirSync,existsSync,readFileSync,writeFileSync} from "node:fs";
const folder=join(homedir(),".lifeline-setup");
mkdirSync(folder,{recursive:true,mode:0o700});
const envFile=join(folder,"push.env");
if(!existsSync(envFile)){
  const {privateKey}=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
  const {x,y,d}=privateKey.export({format:"jwk"});
  const pub=Buffer.concat([Buffer.from([4]),Buffer.from(x,"base64url"),Buffer.from(y,"base64url")]).toString("base64url");
  writeFileSync(envFile,[
    "VAPID_SUBJECT=https://salimsrt636-stack.github.io/lifeline/",
    "VAPID_PUBLIC_KEY="+pub,
    "VAPID_PRIVATE_KEY="+d,
    "PUSH_HOOK_SECRET="+randomBytes(32).toString("hex")
  ].join("\n")+"\n",{flag:"wx",mode:0o600});
}
const secret=readFileSync(envFile,"utf8").match(/^PUSH_HOOK_SECRET=([a-f0-9]{64})$/m)?.[1];
if(!secret)throw Error("Existing push.env is invalid. Check your local setup folder.");
const sql=readFileSync(new URL("../supabase/push-hook.sql",import.meta.url),"utf8");
writeFileSync(join(folder,"push-hook.private.sql"),sql.replaceAll("__HOOK_SECRET__",secret),{mode:0o600});
console.log("Private Supabase setup files are in",folder);
