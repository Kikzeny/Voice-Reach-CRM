import { isTollfree, assertOwnerTollfree } from "@/lib/messaging/isv/tollfree";
import "server-only";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { OWNER_SMS, OWNER_SMS_DISCLOSURES } from "./program";
import { OWNER_SMS_OWNER_ID, listOwnerSmsSubmissions } from "./store";
import { assignmentForOwner, resolveCredential } from "@/lib/messaging/isv/service";
import { validateTwilioSignature, twilioWebhookPublicUrl } from "@/lib/webhooks/twilio-signature";
import { normalizeE164 } from "@/lib/communications/inbound";
import { routingId, sharedReplyHeld } from "@/lib/communications/safety";
import { loadWorkspaceSettings } from "@/lib/settings/load-workspace";
import { isInQuietHours } from "@/lib/compliance/quiet-hours";
import { assertCanSendChannel } from "@/lib/billing/plan-limits";

/** Sandbox only. No Twilio adapter, fetch, live-send capability or enrollment mutation. */
export function confirmationText(scopes: {service:boolean;marketing:boolean}) {
  if (!scopes.service && !scopes.marketing) throw Error("no_selected_scope");
  const categories = [scopes.service ? "requested real estate service messages" : "", scopes.marketing ? "real estate marketing messages" : ""].filter(Boolean).join(" and ");
  return `${OWNER_SMS.legalName}: You are subscribed to ${categories}. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.`;
}

/** Internal test entry point; deliberately NOT exposed by a public or Production route.
 * A recipient-originated JOIN is a candidate final double-opt-in, pending policy review.
 * The existing web form remains unchanged and sends nothing.
 */
export type StagingConsentInput = {ownerId:string;receiptId:string;contactId:string;page?:number};
export function assertOwnerSmsSandbox(input:StagingConsentInput) {
  if (process.env.VERCEL_ENV !== "preview" ||
      process.env.OWNER_SMS_CONFIRMATION_MODE !== "synthetic" ||
      process.env.ALLOW_LIVE_OUTBOUND !== "false" ||
      new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://invalid").hostname !== "jojgdfpmaxvbhobjrsbm.supabase.co")
    throw Error("confirmation_sandbox_disabled");
  if (input.ownerId !== OWNER_SMS_OWNER_ID || !/^[0-9a-f-]{36}$/i.test(input.receiptId) ||
      !Number.isInteger(input.page ?? 0) || (input.page ?? 0) < 0 || (input.page ?? 0) > 100)
    throw Error("invalid_confirmation_context");
}
export async function loadOwnerSmsStagingContext(input:StagingConsentInput,expectedPhone?:string) {
  assertOwnerSmsSandbox(input);
  const assignment=await assignmentForOwner(input.ownerId);
  if(!assignment || assignment.owner_id!==input.ownerId)throw Error("sender_mismatch");
  const {submissions,historyLimited} = await listOwnerSmsSubmissions(input.ownerId,input.page ?? 0);
  const receipt = submissions.find(r => r.id === input.receiptId);
  const phone = expectedPhone ?? receipt?.phone;
  if (historyLimited || !receipt || receipt.phone !== phone || receipt.status !== "approved" ||
      receipt.version !== OWNER_SMS.version || receipt.source !== `https://www.myari.io${OWNER_SMS.path}` ||
      receipt.disclosures.service !== OWNER_SMS_DISCLOSURES.service || receipt.disclosures.marketing !== OWNER_SMS_DISCLOSURES.marketing)
    throw Error("reviewed_matching_consent_required");
  const review = receipt.history[0], now = Date.now(), reviewedAt = Date.parse(review?.createdAt || "");
  if (!review?.verified || review.decision !== "approve" || !review.reference || !Number.isFinite(reviewedAt) ||
      reviewedAt > now || now-reviewedAt > 24*60*60*1000)
    throw Error("confirmation_invitation_expired");
  const scopes = receipt.reviewedScopes;
  if ((!scopes.service && !scopes.marketing) || (scopes.service && !receipt.selected.service) || (scopes.marketing && !receipt.selected.marketing))
    throw Error("invalid_scope");
  if(isTollfree(assignment)) assertOwnerTollfree(assignment);
  const verifiedAt = Date.parse(assignment.verified_at || "");
  const business = await db.from("isv_sending_businesses").select("legal_name,verified_at").eq("owner_id",input.ownerId).eq("id",assignment.business_id).maybeSingle();
  if (business.error || business.data?.legal_name !== OWNER_SMS.legalName || !business.data.verified_at ||
      assignment.registration_status !== "approved" || assignment.verification_source !== "twilio_api" ||
      !assignment.provider_evidence_reference || !assignment.number_associated || (!isTollfree(assignment) && (!assignment.messaging_service_sid || !assignment.brand_sid || !assignment.campaign_sid)) || !assignment.phone_sid || !Number.isFinite(verifiedAt) || verifiedAt>now || now-verifiedAt>86400000)
    throw Error("provider_not_ready");
  const contact = await db.from("contacts").select("owner_id,phone,dnc,opt_out_requested").eq("owner_id",input.ownerId).eq("id",input.contactId).maybeSingle();
  if (contact.error || !contact.data || normalizeE164(contact.data.phone || "") !== phone || contact.data.dnc || contact.data.opt_out_requested)
    throw Error("contact_not_eligible");
  for (const table of ["communication_suppressions","isv_sms_suppressions"]) {
    let q = db.from(table).select("phone").eq("owner_id",input.ownerId).eq("phone",phone);
    q = table === "communication_suppressions" ? q.eq("channel","sms") : q.eq("business_id",assignment.business_id);
    const result = await q.limit(1);
    if (result.error || result.data?.length) throw Error("suppressed_or_unavailable");
  }
  if (await sharedReplyHeld(assignment.from_number,phone!)) throw Error("shared_number_hold");
  const quota = await assertCanSendChannel(input.ownerId,"sms");
  if (!quota.ok) throw Error("subscription_or_usage_hold");
  const {workspace,profile} = await loadWorkspaceSettings(input.ownerId,{outbound:true});
  if (isInQuietHours({quietHoursStart:workspace.quietHoursStart,quietHoursEnd:workspace.quietHoursEnd,timeZone:profile.timezone}))
    throw Error("quiet_hours_no_enrollment");
  return {receipt,assignment,phone:phone!,scopes,now,profile};
}

export async function simulateOwnerConfirmation(input: {
  ownerId: string; receiptId: string; contactId: string; request: Request;
  page?: number; outcome?: "accepted" | "rejected" | "unknown";
}) {
  assertOwnerSmsSandbox(input);
  const text = await input.request.text();
  if (Buffer.byteLength(text) > 4096) throw Error("invalid_event");
  const fields = new URLSearchParams(text), raw = Object.fromEntries(fields);
  if ([...new Set(fields.keys())].some(k => fields.getAll(k).length !== 1)) throw Error("ambiguous_event");
  const assignment = await assignmentForOwner(input.ownerId);
  if (!assignment || assignment.owner_id !== input.ownerId || raw.AccountSid !== assignment.account_sid ||
      normalizeE164(raw.To || "") !== assignment.from_number || !/^SM[0-9a-f]{32}$/i.test(raw.MessageSid || ""))
    throw Error("sender_mismatch");
  const token = await resolveCredential(input.ownerId, assignment.account_sid);
  if (!validateTwilioSignature(token, input.request.headers.get("x-twilio-signature") || "", twilioWebhookPublicUrl(input.request), raw))
    throw Error("invalid_signature");
  if (raw.OptOutType || raw.Body?.trim() !== `JOIN ${input.receiptId}`) throw Error("not_a_confirmation_request");
  const phone = normalizeE164(raw.From || "");
  const context = await loadOwnerSmsStagingContext(input,phone ?? "");
  if(context.assignment.id!==assignment.id || context.assignment.from_number!==assignment.from_number || context.assignment.account_sid!==assignment.account_sid)throw Error("sender_changed");
  const {scopes,now}=context;
  // Existing audit primary-key uniqueness reserves once per receipt, then once per phone/sender/UTC day.
  // Uncertain outcomes remain reserved; no automatic retry or consent/suppression change.
  const body = confirmationText(scopes), key = routingId(`owner-confirmation:${input.ownerId}:${input.receiptId}`);
  const claim = await db.from("audit_logs").insert({id:key,owner_id:input.ownerId,action:"OWNER_SMS_CONFIRMATION_SIMULATION_RESERVED",entity_type:"owner_sms_consent",entity_id:input.receiptId,metadata:{mode:"synthetic",sendingAuthorized:false,scope:scopes}});
  if (claim.error?.code === "23505") return {status:"duplicate",sendingAuthorized:false,enrollmentActivated:false} as const;
  if (claim.error) throw Error("reservation_unavailable");
  const daily = await db.from("audit_logs").insert({id:routingId(`owner-confirmation-day:${input.ownerId}:${assignment.from_number}:${phone}:${new Date(now).toISOString().slice(0,10)}`),owner_id:input.ownerId,action:"OWNER_SMS_CONFIRMATION_SIMULATION_DAILY_LIMIT",entity_type:"owner_sms_consent",entity_id:input.receiptId,metadata:{mode:"synthetic",sendingAuthorized:false}});
  if (daily.error) throw Error(daily.error.code === "23505" ? "daily_confirmation_limit" : "reservation_unavailable");
  const outcome = input.outcome ?? "accepted";
  const result = await db.from("audit_logs").insert({id:routingId(`owner-confirmation-result:${key}`),owner_id:input.ownerId,action:"OWNER_SMS_CONFIRMATION_SIMULATION_RESULT",entity_type:"owner_sms_consent",entity_id:input.receiptId,metadata:{mode:"synthetic",outcome,body,scope:scopes,assignmentId:assignment.id,accountSid:assignment.account_sid,fromNumber:assignment.from_number,campaignSid:assignment.campaign_sid,messagingServiceSid:assignment.messaging_service_sid,brandSid:assignment.brand_sid,phone,phoneControlEvent:raw.MessageSid,confirmationVersion:OWNER_SMS.version,sendingAuthorized:false,enrollmentActivated:false}});
  if (result.error) throw Error("outcome_unavailable_do_not_retry");
  return {status:`simulated_${outcome}`,body,scope:scopes,sendingAuthorized:false,enrollmentActivated:false} as const;
}
