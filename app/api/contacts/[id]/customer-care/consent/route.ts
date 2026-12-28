import { createHash } from "node:crypto";
import { requireUserId } from "@/lib/auth";
import { apiError,apiOk,withApiHandler } from "@/lib/api-response";
import { isUuid } from "@/lib/contacts/is-uuid";
import { normalizeE164 } from "@/lib/communications/inbound";
import { customerCareSender,customerCareStorageAllowed,customerCareBaseUrl } from "@/lib/messaging/isv/customer-care";
import { CareConsentAction } from "@/lib/messaging/isv/customer-care-consent";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
type Route={params:Promise<{id:string}>};
export const GET=withApiHandler<Route>(async(_request,context)=>{
 const owner=await requireUserId(),{id}=await context.params;
 if(!customerCareStorageAllowed()||owner!==customerCareSender.ownerId||!isUuid(id))return apiError("Not found",{status:404});
 const contact=await db.from("contacts").select("id").eq("owner_id",owner).eq("id",id).maybeSingle();
 if(contact.error||!contact.data)return apiError("Contact not available",{status:404});
 const rows=await db.from("audit_logs").select("id,action,metadata,created_at").eq("owner_id",owner).eq("entity_type","customer_care_consent").eq("entity_id",id).order("created_at",{ascending:false}).limit(50);
 if(rows.error)return apiError("Consent history unavailable",{status:503});
 return apiOk({events:rows.data??[],sendingAuthorized:false});
});
export const POST=withApiHandler<Route>(async(request,context)=>{
 const owner=await requireUserId(),{id}=await context.params;
 if(!customerCareStorageAllowed()||owner!==customerCareSender.ownerId||!isUuid(id))return apiError("Not found",{status:404});
 if(request.headers.get("origin")!==customerCareBaseUrl()||!request.headers.get("content-type")?.startsWith("application/json"))return apiError("Request not verified",{status:403});
 const text=await request.text();if(Buffer.byteLength(text)>8192)return apiError("Request too large",{status:413});
 let data:unknown;try{data=JSON.parse(text);}catch{return apiError("Invalid JSON",{status:400});}
 const input=CareConsentAction.parse(data);
 const contact=await db.from("contacts").select("phone").eq("owner_id",owner).eq("id",id).maybeSingle();
 const phone=normalizeE164(contact.data?.phone??"");if(contact.error||!phone)return apiError("Contact not available",{status:404});
 if(input.action==="record"){
  if(Date.parse(input.capturedAt)>Date.now())return apiError("Consent capture cannot be in the future",{status:400});
  const metadata={...input,phone,contactId:id,sender:customerCareSender.legalName,verificationSid:customerCareSender.verificationSid,marketing:false,status:"unverified",recordedBy:owner};
  const digest=createHash("sha256").update(JSON.stringify(metadata)).digest("hex");
  const saved=await db.from("audit_logs").insert({id:input.requestId,owner_id:owner,entity_id:id,entity_type:"customer_care_consent",action:"CUSTOMER_CARE_EVIDENCE_RECORDED",metadata:{...metadata,digest}});
  if(saved.error?.code==="23505"){
   const previous=await db.from("audit_logs").select("metadata").eq("owner_id",owner).eq("id",input.requestId).eq("entity_type","customer_care_consent").eq("entity_id",id).maybeSingle();
   if(previous.error||previous.data?.metadata?.digest!==digest)return apiError("Evidence operation conflicts",{status:409});
  }else if(saved.error)return apiError("Evidence could not be saved",{status:503});
  return apiOk({receiptId:input.requestId,verified:false,sendingAuthorized:false});
 }
 const reviewed=await db.rpc("customer_care_consent_review",{p_owner:owner,p_contact:id,p_receipt:input.receiptId,p_decision:input.action,p_reference:input.reviewReference});
 if(reviewed.error)return apiError("Consent review blocked. Check actual evidence, current sender, withdrawals and suppressions. No text was sent.",{status:409});
 return apiOk({recorded:reviewed.data,sendingAuthorized:false});
});
