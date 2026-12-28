import "server-only";
import { createHash } from "node:crypto";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { assignmentForOwner } from "@/lib/messaging/isv/service";
import { normalizeE164 } from "@/lib/communications/inbound";
import { OWNER_SMS_OWNER_ID, SUBMITTED, ownerSmsServiceConsentIssue } from "./store";
import { isTollfree, assertOwnerTollfree } from "@/lib/messaging/isv/tollfree";
import { OWNER_SMS } from "./program";
import { ServiceContext, renderOwnerServiceMessage } from "./service-context";
import type { SendRequest } from "@/lib/providers/types";

/** Rechecked at authorization AND immediately before the existing atomic dispatch claim.
 * No client body, arbitrary operation key or campaign can acquire service scope.
 * Synthetic confirmations deliberately cannot satisfy the recurring-program gate.
 */
export async function authorizeOwnerServiceRequest(request: SendRequest) {
  if (process.env.OWNER_SMS_SERVICE_ENABLED !== "true") throw Error("Owner service SMS remains disabled.");
  if (request.channel !== "sms" || request.ownerId !== OWNER_SMS_OWNER_ID || !request.contactId ||
      request.campaignId !== "automation-owner-service" || request.approvedMessage || request.mediaUrls?.length)
    throw Error("Invalid owner service delivery context.");
  const input = ServiceContext.parse(request.ownerSmsService);
  const phone = normalizeE164(request.to);
  if (!phone) throw Error("Invalid owner service destination.");
  const issue = await ownerSmsServiceConsentIssue(request.ownerId, phone);
  if (issue) throw Error(issue);
  const assignment = await assignmentForOwner(request.ownerId);
  if (!assignment || assignment.owner_id !== request.ownerId || assignment.approved_purpose !== "service" ||
      (request.from && request.from !== assignment.from_number)) throw Error("Service sender purpose mismatch.");
  if (isTollfree(assignment)) assertOwnerTollfree(assignment);
  const rendered = await renderOwnerServiceMessage({...input,ownerId:request.ownerId,contactId:request.contactId},phone);
  const operation = `owner-service:${createHash("sha256").update(JSON.stringify([
    request.ownerId, assignment.id, request.contactId, phone, input.purpose, input.contextId, rendered.contextVersion,
  ])).digest("hex")}`;
  if (request.body !== rendered.body || request.idempotencyKey !== operation)
    throw Error("Service message content or operation context changed.");
  const receipt = await db.from("audit_logs").select("id,metadata").eq("owner_id",request.ownerId)
    .eq("action",SUBMITTED).contains("metadata",{phone,program:OWNER_SMS.slug})
    .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1).maybeSingle();
  if (receipt.error || !receipt.data?.metadata?.digest) throw Error("Current service receipt is unavailable.");
  // No producer of this LIVE evidence is enabled by this increment. Do not accept SIMULATION events.
  const confirmation = await db.from("audit_logs").select("metadata").eq("owner_id",request.ownerId)
    .eq("action","OWNER_SMS_CONFIRMATION_RESULT").contains("metadata",{
      mode:"live",outcome:"accepted",phone,receiptId:receipt.data.id,receiptDigest:receipt.data.metadata.digest,assignmentId:assignment.id,accountSid:assignment.account_sid,
      fromNumber:assignment.from_number,campaignSid:assignment.campaign_sid,
      messagingServiceSid:assignment.messaging_service_sid,confirmationVersion:OWNER_SMS.version,
      ...(isTollfree(assignment)?{registrationKind:"toll_free",tollfreeVerificationSid:assignment.tollfree_verification_sid}:{}),
    }).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if (confirmation.error || confirmation.data?.metadata?.scope?.service !== true ||
      !/^SM[0-9a-f]{32}$/i.test(confirmation.data.metadata.providerSid || ""))
    throw Error("Verified non-synthetic recurring confirmation is required.");
  return {assignment,operation};
}
