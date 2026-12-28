import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { smsSegments } from "@/lib/messaging/managed-policy";
import { wavSeconds } from "@/lib/assistant/audio";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { hasInternalAccess } from "@/lib/billing/internal/service";
type Kind="sms"|"email"|"voicemail"|"ai";
type Context={ownerId:string;operationKey:string;ordinal:number;uncertain:boolean};
const context=new AsyncLocalStorage<Context>();
export function withInternalAi<T>(ownerId:string,operationKey:string,run:()=>Promise<T>){
 const current=context.getStore();
 if(current){if(current.ownerId!==ownerId)throw Error("Internal provider owner mismatch");return run();}
 return context.run({ownerId,operationKey,ordinal:0,uncertain:false},run);
}
export async function stableInternalOperation(request:Request){
 const supplied=request.headers.get("Idempotency-Key");
 if(supplied){if(supplied.length>128||!/^[a-zA-Z0-9:_-]+$/.test(supplied))throw Error("Invalid operation key");return supplied;}
 const reader=request.clone().body?.getReader();const hash=createHash("sha256");let size=0;
 if(reader)for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>65536){void reader.cancel().catch(()=>undefined);throw Error("Use an explicit operation key for this bounded paid request");}hash.update(part.value);}
 return createHash("sha256").update(new URL(request.url).pathname+":"+hash.digest("hex")).digest("hex");
}
async function payloadDigest(body:RequestInit["body"]){
 const hash=createHash("sha256");
 if(body instanceof FormData){for(const [name,value] of body.entries()){hash.update(name+":");if(typeof value==="string")hash.update(value);else{if(value.size>20*1024*1024)throw Error("Paid file exceeds cost envelope");hash.update(value.type+":"+value.size+":");hash.update(new Uint8Array(await value.arrayBuffer()));}}}
 else hash.update(String(body));
 return hash.digest("hex");
}
export type Boundary={ownerId?:string;operationKey?:string;kind?:Kind;units?:number;contract?:string};
/** Reserve before the real HTTP call. Conservative ceiling is retained even on provider rejection.
 * Transport errors and uncertain outcomes remain held; an existing operation is NEVER sent again.
 * Ordinary subscribers retain the exact existing fetch path. No activation flag supplies price evidence.
 */
export async function internalProviderFetch(url:string,init:RequestInit,boundary:Boundary={}):Promise<Response>{
 const current=context.getStore(),owner=boundary.ownerId??current?.ownerId;
 if(!owner){if(process.env.INTERNAL_ACCOUNT_ACCESS_ENABLED==="true"||process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED==="true")throw Error("An authenticated owner is required at the paid-provider boundary.");return fetch(url,init);}
 if(!await hasInternalAccess(owner))return fetch(url,init);
 if(current&&current.ownerId!==owner)throw Error("Internal provider owner mismatch");
 if(process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED!=="true")throw Error("Internal paid-provider execution is disabled.");
 if((boundary.kind??"ai")!=="ai"&&process.env.ALLOW_LIVE_OUTBOUND!=="true")throw Error("Outbound messaging remains disabled.");
 if(current?.uncertain)throw Error("An uncertain provider outcome blocks automatic retry.");
 const kind=boundary.kind??"ai",units=boundary.units??1;
 const rootKey=boundary.operationKey??current?.operationKey;
 if(!rootKey||rootKey.length>160)throw Error("A stable operation key is required before paid execution.");
 let contract=boundary.contract;
 if(kind==="ai"&&!contract){
  const target=new URL(url);let body:Record<string,unknown>;
  try{body=JSON.parse(String(init.body));}catch{throw Error("This paid payload has no verified cost contract.");}
  const max=Number(body.max_tokens??body.max_output_tokens);
  if(!["api.anthropic.com","api.openai.com"].includes(target.hostname)||!["/v1/messages","/v1/responses"].includes(target.pathname)||init.method!=="POST"||body.stream===true||Buffer.byteLength(String(init.body))>65536||!Number.isInteger(max)||max<1||max>4096||typeof body.model!=="string"||body.model.length>100)throw Error("This AI request exceeds the verified pricing envelope.");
  if(target.hostname==="api.openai.com"&&Array.isArray(body.tools)&&body.tools.some((x:unknown)=>!x||typeof x!=="object"||(x as {type?:string}).type!=="function"))throw Error("Hosted paid tools have no verified cost contract.");
  contract=`${target.hostname}${target.pathname}:${body.model}:json64k-output4096-v1`;
 }
 const target=new URL(url);
 if(target.protocol!=="https:"||target.username||target.password||init.method!=="POST")throw Error("Unsupported paid endpoint.");
 if(kind==="email"){
  const p=JSON.parse(String(init.body));
  if(url!=="https://api.resend.com/emails"||contract!=="resend:email-single-recipient-v1"||units!==1||!Array.isArray(p.to)||p.to.length!==1||p.cc||p.bcc)throw Error("Email cost contract requires one recipient.");
 }else if(kind==="sms"){
  const p=new URLSearchParams(String(init.body));
  if(target.hostname!=="api.twilio.com"||!/^\/2010-04-01\/Accounts\/AC[a-f0-9]{32}\/Messages.json$/i.test(target.pathname)||contract!=="twilio:sms-segment-no-mms-v1"||p.has("MediaUrl")||!/^\+[1-9][0-9]{7,14}$/.test(p.get("To")||"")||units!==smsSegments(p.get("Body")||""))throw Error("SMS pricing envelope mismatch.");
 }else if(kind==="voicemail"){
  const p=new URLSearchParams(String(init.body));
  if(url!=="https://www.mobile-sphere.com/gateway/vmb.php"||contract!=="slybroadcast:one-drop-v1"||units!==1||!/^1?[0-9]{10}$/.test(p.get("c_phone")||""))throw Error("Voicemail cost contract requires one recipient.");
 }else if(boundary.contract){
  if(contract==="openai:whisper-1:verified-wav600seconds-v1"){
   const file=init.body instanceof FormData?init.body.get("file"):null;
   if(url!=="https://api.openai.com/v1/audio/transcriptions"||!(file instanceof Blob)||wavSeconds(new Uint8Array(await file.arrayBuffer()))>600)throw Error("Transcription pricing envelope mismatch.");
  }else if(target.hostname==="api.elevenlabs.io"&&/^\/v1\/text-to-speech\/[^/]+$/.test(target.pathname)){
   const p=JSON.parse(String(init.body));if(typeof p.text!=="string"||p.text.length>5000||contract!==`elevenlabs:${p.model_id}:text5000-v1`)throw Error("Speech pricing envelope mismatch.");
  }else throw Error("Unsupported AI cost contract.");
 }
 if(!contract||contract.length>300||!Number.isSafeInteger(units)||units<1)throw Error("Verified provider contract and units are required.");
 const ordinal=current?current.ordinal++:0;
 const key=createHash("sha256").update(JSON.stringify([rootKey,ordinal])).digest("hex");
 // Hashes bind retry intent without retaining recipients, credentials or message contents in budget history.
 const fingerprint=createHash("sha256").update(JSON.stringify([url,kind,units,contract,await payloadDigest(init.body)])).digest("hex");
 const r=await db.rpc("internal_account_reserve_boundary",{p_owner:owner,p_kind:kind,p_key:key,p_units:units,p_fingerprint:fingerprint,p_contract:contract});
 if(r.error||!r.data?.fresh){if(current)current.uncertain=true;throw Error("Budget, pricing evidence or duplicate protection denied paid execution. Recover the existing result instead of retrying.");}
 try{
  const response=await fetch(url,{...init,redirect:"error"});
  const settled=await db.rpc("internal_account_settle",{p_owner:owner,p_reservation:r.data.id,p_outcome:response.status>=500?"unknown":"committed"});
  if(settled.error){if(current)current.uncertain=true;throw Error("Provider accounting is uncertain; do not repeat this operation.");}
  if(response.status>=500&&current)current.uncertain=true;
  return response;
 }catch(e){
  if(current)current.uncertain=true;
  try{await db.rpc("internal_account_settle",{p_owner:owner,p_reservation:r.data.id,p_outcome:"unknown"});}catch{/* Reservation remains held. */}
  throw e;
 }
}
