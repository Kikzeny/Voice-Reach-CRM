import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { customerCareSender } from "./customer-care";

// A check-in uses the actual verified grant as its idempotent context.
// Neither a generic CRM preference nor an appointment implies this permission.
export async function agentCheckIn(owner: string, contact: string, phone: string, business?: string) {
  if (!business || !phone || owner !== customerCareSender.ownerId) return null;
  const {data: grant, error} = await db.from("isv_sms_consent")
    .select("id,status,source,proof_reference,disclosure_version,captured_at")
    .eq("owner_id", owner).eq("business_id", business).eq("contact_id", contact)
    .eq("phone", phone).eq("tollfree_verification_sid", customerCareSender.verificationSid)
    .eq("purpose", "service").order("captured_at", {ascending:false})
    .order("created_at", {ascending:false}).limit(1).maybeSingle();
  if (error || !grant?.id || grant.status !== "granted" ||
      grant.source !== "verified_customer_care_confirmation" ||
      grant.proof_reference !== "customer-care-audit:" + grant.id ||
      !grant.disclosure_version || !(Date.parse(grant.captured_at) <= Date.now())) return null;
  const evidence = (id:string, action:string) => db.from("audit_logs").select("metadata")
    .eq("owner_id", owner).eq("entity_id", contact).eq("entity_type", "customer_care_consent")
    .eq("id", id).eq("action", action).maybeSingle();
  const decision = await evidence(grant.id, "CUSTOMER_CARE_CONSENT_REVIEWED");
  const review = decision.data?.metadata;
  if (decision.error || review?.decision !== "approve" || review.phone !== phone || !review.receiptId) return null;
  const recorded = await evidence(review.receiptId, "CUSTOMER_CARE_EVIDENCE_RECORDED");
  const record = recorded.data?.metadata;
  if (recorded.error || record?.agentCheckIn !== true || record.service !== true || record.marketing !== false ||
      record.phone !== phone || record.verificationSid !== customerCareSender.verificationSid ||
      record.disclosureVersion !== grant.disclosure_version ||
      Date.parse(record.capturedAt) !== Date.parse(grant.captured_at)) return null;
  return { purpose: "agent_check_in" as const, contextId: grant.id, date: grant.captured_at };
}
