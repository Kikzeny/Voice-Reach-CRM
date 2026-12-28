import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { OWNER_SMS } from "./program";
import { assertOwnerSmsSandbox, loadOwnerSmsStagingContext } from "./confirmation-staging";
import { routingId } from "@/lib/communications/safety";
import { renderOwnerServiceMessage } from "./service-context";

const Input = z.object({
  ownerId:z.string(),receiptId:z.string().uuid(),contactId:z.string().uuid(),
  purpose:z.enum(["appointment_reminder","inquiry_follow_up","transaction_update"]),
  contextId:z.string().uuid(),page:z.number().int().min(0).max(100).optional(),
  outcome:z.enum(["accepted","rejected","unknown"]).optional(),
}).strict();

/** No free-text service bypass. This server renders a fixed message from owned facts.
 * It has no live adapter and fails in Production, just like confirmation simulation.
 */
export async function simulateOwnerServiceMessage(value:unknown) {
  const input=Input.parse(value);
  assertOwnerSmsSandbox(input);
  const context=await loadOwnerSmsStagingContext(input);
  if(!context.scopes.service)throw Error("service_scope_required");
  const confirmationKey=routingId(`owner-confirmation:${input.ownerId}:${input.receiptId}`);
  const result=await db.from("audit_logs").select("metadata").eq("owner_id",input.ownerId)
    .eq("id",routingId(`owner-confirmation-result:${confirmationKey}`))
    .eq("action","OWNER_SMS_CONFIRMATION_SIMULATION_RESULT").eq("entity_id",input.receiptId).maybeSingle();
  const proof=result.data?.metadata;
  if(result.error || proof?.mode!=="synthetic" || proof.outcome!=="accepted" ||
      proof.assignmentId!==context.assignment.id || proof.accountSid!==context.assignment.account_sid ||
      proof.fromNumber!==context.assignment.from_number || proof.phone!==context.phone ||
      proof.campaignSid!==context.assignment.campaign_sid || proof.messagingServiceSid!==context.assignment.messaging_service_sid || proof.brandSid!==context.assignment.brand_sid ||
      proof.confirmationVersion!==OWNER_SMS.version || proof.scope?.service!==true ||
      !/^SM[0-9a-f]{32}$/i.test(proof.phoneControlEvent || ""))
    throw Error("completed_confirmation_required");
  const {body,contextVersion}=await renderOwnerServiceMessage(input,context.phone,context.now);
  const key=routingId(`owner-service:${input.ownerId}:${context.assignment.id}:${input.receiptId}:${input.purpose}:${input.contextId}:${contextVersion}`);
  const hash=createHash("sha256").update(body).digest("hex");
  const claim=await db.from("audit_logs").insert({id:key,owner_id:input.ownerId,action:"OWNER_SMS_SERVICE_SIMULATION_RESERVED",entity_type:"owner_sms_consent",entity_id:input.receiptId,
    metadata:{mode:"synthetic",purpose:input.purpose,contextId:input.contextId,contextVersion,payloadHash:hash,assignmentId:context.assignment.id,sendingAuthorized:false}});
  if(claim.error?.code==="23505") {
    const prior=await db.from("audit_logs").select("metadata").eq("owner_id",input.ownerId).eq("id",key).eq("action","OWNER_SMS_SERVICE_SIMULATION_RESERVED").maybeSingle();
    if(prior.error || prior.data?.metadata.payloadHash!==hash)throw Error("service_operation_conflict");
    return {status:"duplicate",sendingAuthorized:false} as const;
  }
  if(claim.error)throw Error("service_reservation_unavailable");
  const outcome=input.outcome??"accepted";
  const saved=await db.from("audit_logs").insert({id:routingId(`owner-service-result:${key}`),owner_id:input.ownerId,action:"OWNER_SMS_SERVICE_SIMULATION_RESULT",entity_type:"owner_sms_consent",entity_id:input.receiptId,
    metadata:{mode:"synthetic",outcome,purpose:input.purpose,contextId:input.contextId,payloadHash:hash,sendingAuthorized:false}});
  if(saved.error)throw Error("service_outcome_unknown_do_not_retry");
  return {status:`simulated_${outcome}`,body,classification:"service",purpose:input.purpose,sendingAuthorized:false} as const;
}
