import "server-only";
import { OWNER_SMS_OWNER_ID } from "@/lib/messaging/owner-sms/store";
import type { Assignment } from "./service";
export const OWNER_TOLLFREE = {number:"+18339977884",verificationSid:"HH778d7e5e2b869c6212035c6ac543808c"} as const;
export function isTollfree(a: Assignment) { return a.registration_kind === "toll_free"; }
export function assertOwnerTollfree(a: Assignment) {
  if (process.env.OWNER_TOLLFREE_RECOVERY_ENABLED !== "true" || a.owner_id !== OWNER_SMS_OWNER_ID ||
      a.from_number !== OWNER_TOLLFREE.number || a.tollfree_verification_sid !== OWNER_TOLLFREE.verificationSid ||
      a.approved_purpose !== "service" || a.brand_sid || a.campaign_sid)
    throw Error("Owner toll-free Customer Care recovery remains disabled or mismatched.");
}
/** Official Twilio SDK tollfreeVerification.ts: TWILIO_APPROVED, not the UI label Approved.
 * HH evidence is independent of local A2P BN/QE. Unknown/missing fields fail closed.
 */
export async function readOwnerTollfreeEvidence(a: Assignment, token:string, business:{legal_name:string;website:string;customer_profile_sid?:string|null}) {
  assertOwnerTollfree(a);
  if (!/^AC[0-9a-f]{32}$/i.test(a.account_sid) || !/^PN[0-9a-f]{32}$/i.test(a.phone_sid || "") ||
      (a.messaging_service_sid && !/^MG[0-9a-f]{32}$/i.test(a.messaging_service_sid))) throw Error("Invalid toll-free provider references.");
  const read=async(url:string)=>{
    const r=await fetch(url,{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Authorization:`Basic ${Buffer.from(`${a.account_sid}:${token}`).toString("base64")}`}});
    if(!r.ok)throw Error("Toll-free provider evidence unavailable.");
    return r.json();
  };
  const verification=await read(`https://messaging.twilio.com/v1/Tollfree/Verifications/${a.tollfree_verification_sid}`);
  const phone=await read(`https://api.twilio.com/2010-04-01/Accounts/${a.account_sid}/IncomingPhoneNumbers/${a.phone_sid}.json`);
  let member=true;
  if(a.messaging_service_sid){const p=await read(`https://messaging.twilio.com/v1/Services/${a.messaging_service_sid}/PhoneNumbers/${a.phone_sid}`);member=p.account_sid===a.account_sid&&p.service_sid===a.messaging_service_sid&&p.sid===a.phone_sid&&p.phone_number===a.from_number;}
  const approved=verification.sid===a.tollfree_verification_sid && verification.account_sid===a.account_sid &&
    verification.status==="TWILIO_APPROVED" && verification.tollfree_phone_number_sid===a.phone_sid &&
    verification.tollfree_phone_number===a.from_number && verification.business_name===business.legal_name &&
    verification.business_website===business.website &&
    (!business.customer_profile_sid || verification.customer_profile_sid===business.customer_profile_sid) &&
    Array.isArray(verification.use_case_categories) && verification.use_case_categories.length===1 && verification.use_case_categories[0]==="CUSTOMER_CARE" &&
    typeof verification.opt_in_type==="string" && !!verification.opt_in_type &&
    Array.isArray(verification.opt_in_image_urls) && verification.opt_in_image_urls.length>0 &&
    phone.sid===a.phone_sid && phone.account_sid===a.account_sid && phone.phone_number===a.from_number && phone.capabilities?.sms===true && member;
  return {approved,evidence:JSON.stringify({kind:"toll_free",account:a.account_sid,phone:a.phone_sid,number:a.from_number,verification:a.tollfree_verification_sid,status:verification.status,purpose:"CUSTOMER_CARE",messagingService:a.messaging_service_sid,legalName:business.legal_name,website:business.website})};
}
