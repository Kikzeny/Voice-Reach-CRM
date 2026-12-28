import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { apiOk,apiError,withApiHandler } from "@/lib/api-response";
import { internalStatus,changeInternalPolicy,simulateInternalUsage,internalEnabled } from "@/lib/billing/internal/service";
import { PolicyChange,warnings,FOUNDER_ID,isInternalIdentity } from "@/lib/billing/internal/policy";
export const GET=withApiHandler(async(request)=>{
 const owner=await requireUserId();if(!internalEnabled(owner))return apiError("Internal account access is unavailable.",{status:404});
 if(request.headers.get("X-MyARI-Owner")&&request.headers.get("X-MyARI-Owner")!==owner)return apiError("Account unavailable.",{status:404});
 const params=new URL(request.url).searchParams;const target=params.get("policyFor")||owner;
 if([...params.keys()].some(k=>k!=="policyFor")||params.getAll("policyFor").length>1)return apiError("Account unavailable.",{status:404});
 if(target!==owner&&(owner!==FOUNDER_ID||!isInternalIdentity(target)))return apiError("Policy unavailable.",{status:403});
 try{const status=await internalStatus(target);if(!status)return apiOk({enabled:false});
 const notices=Object.entries(status.dailyLimits as Record<string,number>).flatMap(([kind,limit])=>warnings(Number(status.dailyUsed?.[kind]||0)+Number(status.dailyOpening?.[kind]||0),limit).map(threshold=>({kind,threshold,period:status.dayStart})));
 notices.push(...warnings(Number(status.usedBudgetMicros)+Number(status.heldBudgetMicros)+Number(status.openingBudgetMicros),Number(status.monthlyBudgetMicros)).map(threshold=>({kind:"spending",threshold,period:status.monthStart})));
 return apiOk({status,notices,canAdjust:owner===FOUNDER_ID,providerCalls:0});
 }catch{return apiError("Internal usage is unavailable. No counters are fabricated.",{status:503});}
});
const Body=z.discriminatedUnion("action",[
 z.object({action:z.literal("policy"),policy:PolicyChange}).strict(),
 z.object({action:z.literal("simulate"),kind:z.enum(["sms","email","voicemail","ai"]),operationKey:z.string().min(1).max(200),units:z.number().int().positive().max(1000000),fingerprint:z.string().regex(/^[0-9a-f]{64}$/),outcome:z.enum(["committed","released","unknown"])}).strict()
]);
export const POST=withApiHandler(async(request)=>{
 const owner=await requireUserId();if(!internalEnabled(owner))return apiError("Internal account access is unavailable.",{status:404});
 if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site")return apiError("Submit from your workspace.",{status:403});
 if(!request.headers.get("content-type")?.startsWith("application/json"))return apiError("Use JSON.",{status:415});
 const text=await request.text();if(Buffer.byteLength(text)>8192)return apiError("Request too large.",{status:413});
 try{const b=Body.parse(JSON.parse(text));
 return apiOk(b.action==="policy"?await changeInternalPolicy(owner,b.policy):await simulateInternalUsage(owner,b));
 }catch(e){return apiError(e instanceof Error&&e.message==="forbidden"?"Only the authorized founder may adjust internal policies.":"Internal policy, budget or duplicate protection denied this operation.",{status:e instanceof Error&&e.message==="forbidden"?403:409});}
});
