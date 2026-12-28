import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { FOUNDER_ID, isInternalIdentity, PolicyChange } from "./policy";
export function internalEnabled(owner:string){return isInternalIdentity(owner)&&process.env.INTERNAL_ACCOUNT_ACCESS_ENABLED==="true";}
export async function internalStatus(owner:string){
 if(!internalEnabled(owner))return null;
 const r=await db.rpc("internal_account_status",{p_owner:owner});
 if(r.error)throw Error("Internal access storage is unavailable; no paid activity is authorized.");
 return r.data?{...r.data,paidExecutionGateEnabled:process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED==="true"}:null;
}
export async function hasInternalAccess(owner:string){return (await internalStatus(owner))?.enabled===true;}
export async function changeInternalPolicy(actor:string,value:unknown){
 if(actor!==FOUNDER_ID || !internalEnabled(actor))throw Error("forbidden");
 const current=await internalStatus(actor);
 if(current && current.enabled!==true)throw Error("forbidden");
 const p=PolicyChange.parse(value);
 const r=await db.rpc("internal_account_policy_change",{p_actor:actor,p_owner:p.ownerId,p_expected:p.expectedVersion,p_enabled:p.enabled,p_daily:p.dailyLimits,p_budget:p.monthlyBudgetMicros,p_reason:p.reason});
 if(r.error)throw Error("Internal policy changed or storage is unavailable. Refresh before retrying.");
 return r.data;
}
/** No switch authorizes unverified real-provider expenditure. Synthetic budget engine is separate. */
export async function internalPaidActivityIssue(owner:string){
 return await hasInternalAccess(owner)?"Internal complimentary access is active. Paid-provider activation remains disabled pending verified rates, opening balances and explicit authorization.":null;
}
export async function simulateInternalUsage(actor:string,input:{kind:"sms"|"email"|"voicemail"|"ai";operationKey:string;units:number;fingerprint:string;outcome:"committed"|"released"|"unknown"}){
 if(process.env.VERCEL_ENV!=="preview" || process.env.INTERNAL_ACCOUNT_SYNTHETIC_ENABLED!=="true" || process.env.ALLOW_LIVE_OUTBOUND!=="false" || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||"https://invalid").hostname!=="jojgdfpmaxvbhobjrsbm.supabase.co" || !internalEnabled(actor))throw Error("Internal synthetic acceptance is disabled.");
 const r=await db.rpc("internal_account_reserve",{p_owner:actor,p_kind:input.kind,p_key:input.operationKey,p_units:input.units,p_fingerprint:input.fingerprint});
 if(r.error)throw Error("Internal budget or daily allowance denied this synthetic operation.");
 if(!r.data?.fresh)return {duplicate:true,providerCalls:0};
 const s=await db.rpc("internal_account_settle",{p_owner:actor,p_reservation:r.data.id,p_outcome:input.outcome});
 if(s.error)throw Error("Synthetic outcome uncertain; do not retry automatically.");
 return {reservation:r.data,providerCalls:0,outcome:input.outcome};
}
