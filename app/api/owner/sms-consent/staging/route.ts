import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { apiError, apiSuccess } from "@/lib/api-response";
import { OWNER_SMS_OWNER_ID } from "@/lib/messaging/owner-sms/store";
import { assertOwnerSmsSandbox, simulateOwnerConfirmation } from "@/lib/messaging/owner-sms/confirmation-staging";
import { simulateOwnerServiceMessage } from "@/lib/messaging/owner-sms/service-staging";

const common={receiptId:z.string().uuid(),contactId:z.string().uuid(),page:z.number().int().min(0).max(100).optional(),outcome:z.enum(["accepted","rejected","unknown"]).optional()};
const Body=z.discriminatedUnion("action",[
 z.object({...common,action:z.literal("confirmation"),signature:z.string().min(1).max(256),event:z.object({AccountSid:z.string().max(40),MessageSid:z.string().max(40),From:z.string().max(32),To:z.string().max(32),Body:z.string().max(128),OptOutType:z.string().max(16).optional()}).strict()}).strict(),
 z.object({...common,action:z.literal("service"),purpose:z.enum(["appointment_reminder","inquiry_follow_up","transaction_update"]),contextId:z.string().uuid()}).strict(),
]);

/** Authenticated sandbox gateway, never a live-send/public opt-in endpoint. */
export async function POST(request:Request) {
 if(process.env.VERCEL_ENV!=="preview" || process.env.OWNER_SMS_CONFIRMATION_MODE!=="synthetic" || process.env.ALLOW_LIVE_OUTBOUND!=="false")
   return apiError("SMS staging workspace is disabled.",{status:503});
 try {
   const ownerId=await requireUserId();
   if(ownerId!==OWNER_SMS_OWNER_ID)return apiError("Not authorized.",{status:403});
   if(request.headers.get("origin")!==new URL(request.url).origin || request.headers.get("sec-fetch-site")==="cross-site")
     return apiError("Use the authorized staging workspace.",{status:403});
   if(!request.headers.get("content-type")?.startsWith("application/json"))return apiError("Use JSON.",{status:415});
   const reader=request.body?.getReader();if(!reader)return apiError("No request received.",{status:400});
   const decoder=new TextDecoder();let text="",size=0;
   for(;;){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>8192){await reader.cancel();return apiError("Request too large.",{status:413});}text+=decoder.decode(chunk.value,{stream:true});}text+=decoder.decode();
   const body=Body.parse(JSON.parse(text));
   const context={ownerId,receiptId:body.receiptId,contactId:body.contactId,page:body.page,outcome:body.outcome};
   assertOwnerSmsSandbox(context);
   if(body.action==="service")return apiSuccess(await simulateOwnerServiceMessage({...context,purpose:body.purpose,contextId:body.contextId}));
   const url=new URL("/api/webhooks/twilio/sms",request.url).href;
   const event=Object.fromEntries(Object.entries(body.event).filter((entry):entry is [string,string]=>typeof entry[1]==="string"));
   const proof=new Request(url,{method:"POST",headers:{"x-twilio-signature":body.signature},body:new URLSearchParams(event)});
   return apiSuccess(await simulateOwnerConfirmation({...context,request:proof}));
 } catch(error) {
   if(error instanceof Error && error.message==="Unauthorized")return apiError("Sign in required.",{status:401});
   if(error instanceof z.ZodError || error instanceof SyntaxError)return apiError("Check the staging request.",{status:400});
   const code=error instanceof Error && /^[a-z][a-z0-9_]{1,80}$/.test(error.message)?error.message:"staging_check_failed";
   return apiError("Staging safety check blocked this request.",{status:409,code});
 }
}
