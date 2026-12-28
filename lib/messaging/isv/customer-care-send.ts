import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isInQuietHours } from "@/lib/compliance/quiet-hours";
import { sharedReplyHeld } from "@/lib/communications/safety";
import { normalizeE164 } from "@/lib/communications/inbound";
import { smsSegments } from "@/lib/messaging/managed-policy";
import { renderOwnerServiceMessage, type OwnerServiceContext } from "@/lib/messaging/owner-sms/service-context";
import { loadWorkspaceSettings } from "@/lib/settings/load-workspace";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { customerCareSender, inboundCustomerCareAccount } from "./customer-care";
import { OWNER_SMS } from "@/lib/messaging/owner-sms/program";
import { agentCheckIn } from "./agent-check-in";
import { finishSms, resolveCredential } from "./service";

const verification = customerCareSender.verificationSid;
type Context = (OwnerServiceContext | { purpose:"internal_home_search_qa"; contextId:string } | { purpose: "agent_check_in"; contextId: string }) & { ownerId: string; contactId: string };

export async function customerCareReview(input: Context) {
  if (input.ownerId !== customerCareSender.ownerId) throw Error("Workspace unavailable");
  const [contact, assignment] = await Promise.all([
    db.from("contacts").select("phone,dnc,opt_out_requested")
      .eq("owner_id", input.ownerId).eq("id", input.contactId).maybeSingle(),
    db.from("isv_sms_assignments").select("id,business_id,account_sid,phone_sid,messaging_service_sid,registration_kind,tollfree_verification_sid,approved_purpose,registration_status,number_associated,messaging_enabled,verification_source,verified_at")
      .eq("owner_id", input.ownerId).eq("from_number", customerCareSender.number).eq("active", true).maybeSingle(),
  ]);
  const recipient = normalizeE164(contact.data?.phone ?? "");
  if (contact.error || !recipient || !/^\+1[0-9]{10}$/.test(recipient)) throw Error("Invalid contact");
  let rendered: { body:string; contextVersion:string };
  const test = input.purpose === "internal_home_search_qa";
  if (test) {
    if (recipient !== OWNER_SMS.phone || input.contextId !== input.contactId)
      throw Error("Test recipient mismatch");
    rendered = { body: "KikRealty: Thanks for your home-search inquiry! I'd be happy to help you explore your options. Reply STOP to opt out or HELP for help.", contextVersion: "internal-home-search-qa-v1" };
  } else if (input.purpose === "agent_check_in") {
    const grant = await agentCheckIn(input.ownerId, input.contactId, recipient, assignment.data?.business_id);
    if (!grant || input.contextId !== grant.contextId) throw Error("No current check-in permission");
    rendered = {
      body: `${customerCareSender.legalName}: Do you need help with your real estate search? Reply with your question. Reply STOP to opt out or HELP for help.`,
      contextVersion: grant.contextId,
    };
  } else {
    rendered = await renderOwnerServiceMessage(input, recipient);
  }
  const body = rendered.body;
  const segments = smsSegments(body);
  const sender = assignment.data;
  const operation = `care:${createHash("sha256").update(JSON.stringify([
    input.ownerId, input.contactId, input.purpose, input.contextId,
  ])).digest("hex")}`;
  const hash = createHash("sha256").update(JSON.stringify([
    operation, sender?.id, sender?.account_sid, sender?.phone_sid,
    sender?.messaging_service_sid, recipient, rendered.contextVersion, body,
  ])).digest("hex");
  let issue = "";
  const secret = process.env.CUSTOMER_CARE_833_REVIEW_SECRET;
  if (contact.data?.dnc || contact.data?.opt_out_requested) issue = "SMS is suppressed for this contact.";
  else if (process.env.CUSTOMER_CARE_833_SEND_ENABLED !== (test ? "test_only" : "true") ||
      process.env.ALLOW_LIVE_OUTBOUND !== "true" ||
      process.env.VERCEL_ENV !== "production" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://qlochlyyimulyzzrzyac.supabase.co" ||
      process.env.APP_BASE_URL?.replace(/\/$/, "") !== "https://www.myari.io" ||
      !secret || secret.length < 32)
    issue = "Customer Care sending is paused.";
  else if (assignment.error || !sender || sender.account_sid !== inboundCustomerCareAccount() ||
      sender.registration_kind !== "toll_free" || sender.tollfree_verification_sid !== verification ||
      sender.approved_purpose !== "service" || sender.registration_status !== "approved" ||
      !sender.number_associated || !sender.messaging_enabled || !["twilio_api","twilio_console_review"].includes(sender.verification_source) ||
      sender.phone_sid !== customerCareSender.phoneSid ||
      sender.messaging_service_sid !== null ||
      !(Date.parse(sender.verified_at) <= Date.now() && Date.parse(sender.verified_at) >= Date.now() - 86400000) ||
      segments < 1 || segments > 3)
    issue = "The Customer Care sender or message is awaiting verification.";
  else {
    const [policy, consent, suppressed, managedSuppression, existing, settings, sharedHold] = await Promise.all([
      db.from("customer_care_sms_policy").select("evidence_reference,cents_cap,enabled,expires_at,opening_month,account_sid,phone_sid,service_sid,test_only,test_contact_id,test_operation_key,test_payload_hash,test_total_micros")
        .eq("owner_id", input.ownerId).eq("assignment_id", sender.id).maybeSingle(),
      db.from("isv_sms_consent").select("id,status,source,proof_reference,disclosure_version,captured_at")
        .eq("owner_id", input.ownerId).eq("business_id", sender.business_id).eq("contact_id", input.contactId)
        .eq("phone", recipient).eq("tollfree_verification_sid", verification).eq("purpose", "service")
        .order("captured_at", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      db.from("communication_suppressions").select("phone").eq("owner_id", input.ownerId)
        .eq("phone", recipient).eq("channel", "sms").limit(1),
      db.from("isv_sms_suppressions").select("phone").eq("owner_id", input.ownerId)
        .eq("phone", recipient).eq("business_id", sender.business_id).limit(1),
      db.from("isv_sms_dispatches").select("operation_key").eq("owner_id", input.ownerId)
        .eq("operation_key", operation).maybeSingle(),
      loadWorkspaceSettings(input.ownerId, { outbound: true }),
      sharedReplyHeld(customerCareSender.number, recipient),
    ]);
    if (sharedHold || suppressed.error || managedSuppression.error || suppressed.data?.length || managedSuppression.data?.length)
      issue = "SMS suppression prevents delivery or could not be verified.";
    else if (consent.error || (test ? consent.data?.status === "revoked" : (
        consent.data?.status !== "granted" ||
        (input.purpose === "agent_check_in" && consent.data.id !== input.contextId) ||
        consent.data.source !== "verified_customer_care_confirmation" ||
        !consent.data.proof_reference?.trim() || !consent.data.disclosure_version?.trim() ||
        !(Date.parse(consent.data.captured_at) <= Date.now()))))
      issue = "Verified Customer Care consent is required.";
    else if (policy.error || !policy.data?.enabled || !(Date.parse(policy.data.expires_at) > Date.now()) ||
        policy.data.opening_month !== new Date().toISOString().slice(0, 7) + "-01" ||
        policy.data.account_sid !== sender.account_sid || policy.data.phone_sid !== sender.phone_sid ||
        policy.data.service_sid !== sender.messaging_service_sid ||
        (test && (segments !== 1 || policy.data.test_only !== true ||
          policy.data.test_total_micros !== 5_000_000 || policy.data.cents_cap !== 500 ||
          Date.parse(policy.data.expires_at) > Date.now() + 900_000 ||
          policy.data.evidence_reference !== "owner-test:" + hash)) ||
        (policy.data.test_only && (policy.data.test_contact_id!==input.contactId || policy.data.test_operation_key!==operation || policy.data.test_payload_hash!==hash || !policy.data.test_total_micros)))
      issue = "Customer Care spending authorization is unavailable.";
    else if (existing.error || existing.data) issue = "This service message is already recorded or awaiting reconciliation.";
    else if (!settings.profile.timezone || isInQuietHours({
      quietHoursStart: settings.workspace.quietHoursStart,
      quietHoursEnd: settings.workspace.quietHoursEnd,
      timeZone: settings.profile.timezone,
    })) issue = "Delivery is restricted by workspace quiet hours.";
  }
  if (test && !issue) {
    const proof = await db.from("audit_logs").select("id").eq("owner_id",input.ownerId)
      .eq("entity_type","customer_care_consent").eq("entity_id",input.contactId)
      .eq("action","OWNER_SINGLE_SMS_AUTHORIZED").eq("metadata->>payload",hash)
      .eq("metadata->>phone",recipient).eq("metadata->>operation",operation)
      .eq("metadata->>verification",verification).eq("metadata->>scope","one_internal_home_search")
      .maybeSingle();
    if (proof.error || !proof.data) issue = "One-time permission required.";
  }
  return { body, recipient, sender, segments, issue, operation, hash };
}

function sign(hash: string, expiry: string) {
  return createHmac("sha256", process.env.CUSTOMER_CARE_833_REVIEW_SECRET!).update(`${hash}:${expiry}`).digest("hex");
}

export function reviewToken(hash: string) {
  const expiry = String(Date.now() + 300_000);
  return `${expiry}.${sign(hash, expiry)}`;
}

export async function submitCustomerCare(input: Context, token: string) {
  const preview = await customerCareReview(input);
  const { sender, recipient, body, operation, hash, segments } = preview;
  if (preview.issue || !sender) return { issue: preview.issue || "Sender unavailable." };
  const [expiry, signature] = token.split(".");
  if (!/^\d{13}\.[a-f0-9]{64}$/.test(token) || Number(expiry) <= Date.now() ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(hash, expiry))))
    return { issue: "This review expired or changed. Review the message again." };

  const credential = await resolveCredential(input.ownerId, sender.account_sid);
  const reserved = await db.rpc("customer_care_sms_reserve", {
    p_owner: input.ownerId, p_assignment: sender.id, p_contact: input.contactId,
    p_phone: recipient, p_key: operation, p_hash: hash, p_body: body, p_segments: segments,
    p_account: sender.account_sid, p_phone_sid: sender.phone_sid, p_service: sender.messaging_service_sid,
  });
  if (reserved.error || reserved.data !== true)
    return { issue: "Message blocked by spending, consent or duplicate protection. Refresh the conversation before retrying." };

  let state: "sent" | "failed" | "unknown" = "unknown";
  let sid: string | undefined;
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sender.account_sid}/Messages.json`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Basic ${Buffer.from(`${sender.account_sid}:${credential}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: recipient, From: customerCareSender.number,
        Body: body, StatusCallback: `${process.env.APP_BASE_URL!.replace(/\/$/, "")}/api/webhooks/twilio/customer-care/delivery`,
      }),
    });
    if (response.ok) {
      const data = await response.json();
      if (typeof data.sid === "string" && /^SM[0-9a-f]{32}$/i.test(data.sid)) {
        sid = data.sid;
        state = "sent";
      }
    } else if (response.status >= 400 && response.status < 500) state = "failed";
  } catch { /* Unknown stays reserved and must be reconciled without retry. */ }

  try {
    await finishSms(input.ownerId, operation, state, sid);
  } catch {
    return { issue: "The submission outcome is unknown. Do not send it again." };
  }
  return state === "sent" ? { submitted: true } : {
    issue: state === "failed" ? "The provider declined the message." : "The submission outcome is unknown. Do not send it again.",
  };
}
