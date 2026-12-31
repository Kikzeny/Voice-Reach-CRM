import { plannerOwner } from "@/lib/life-legacy/access";
import { blankAnnual,blankDaily,validKey,validate } from "@/lib/life-legacy/model";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
export const dynamic="force-dynamic";
function reply(value:unknown,status=200){return Response.json(value,{status,headers:{"Cache-Control":"private, no-store","Vary":"Cookie, Authorization"}});}
async function authorize(request:Request){const owner=await plannerOwner();return owner&&request.headers.get("X-MyARI-Owner")===owner?owner:null;}
export async function GET(request:Request){
 const owner=await authorize(request);if(!owner)return reply({error:"Unavailable."},404);
 const p=new URL(request.url).searchParams,key=p.get("key");
 if(!validKey(key)||[...p.keys()].some(k=>k!=="key")||p.getAll("key").length!==1)return reply({error:"Invalid planner date."},400);
 try{
  const r=await db.from("private_life_legacy").select("owner_id,record_key,payload,version").eq("owner_id",owner).eq("record_key",key).maybeSingle();
  if(r.error)throw Error();
  if(!r.data)return reply({record:key==="annual"?blankAnnual():blankDaily(),version:0});
  if(r.data.owner_id!==owner||r.data.record_key!==key||!validate(key,r.data.payload)||!Number.isInteger(r.data.version)||r.data.version<1)throw Error();
  return reply({record:r.data.payload,version:r.data.version});
 }catch{return reply({error:"Private planner storage is unavailable. Nothing was changed."},503);}
}
export async function POST(request:Request){
 const owner=await authorize(request);if(!owner)return reply({error:"Unavailable."},404);
 if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site")return reply({error:"Save from your workspace."},403);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Use JSON."},415);
 let body;
 try{const raw=await request.text();if(new TextEncoder().encode(raw).length>60000)return reply({error:"Planner update is too large."},413);body=JSON.parse(raw);}
 catch{return reply({error:"Invalid update."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==3||!Object.hasOwn(body,"key")||!Object.hasOwn(body,"version")||!Object.hasOwn(body,"record")||!validKey(body.key)||!Number.isSafeInteger(body.version)||body.version<0||!validate(body.key,body.record))return reply({error:"Invalid planner update."},400);
 try{
  const r=await db.rpc("save_private_life_legacy",{p_owner:owner,p_key:body.key,p_expected:body.version,p_payload:body.record});
  if(r.error){if(r.error.message.includes("LIFE_LEGACY_CONFLICT"))return reply({error:"This planner changed in another session. Your unsaved edits are still here; refresh only after copying them."},409);throw Error();}
  if(!r.data||r.data.owner_id!==owner||r.data.record_key!==body.key||r.data.version!==body.version+1||!validate(body.key,r.data.payload))throw Error();
  return reply({version:r.data.version});
 }catch{return reply({error:"Save was not confirmed. Your edits remain in this session."},503);}
}
