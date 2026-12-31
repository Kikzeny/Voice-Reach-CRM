import { customerCareSender, inboundCustomerCareAccount } from "./customer-care";
import { normalizeE164 } from "@/lib/communications/inbound";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { resolveCredential, digest } from "@/lib/messaging/isv/service";
import {
  validateTwilioSignature,
  twilioWebhookPublicUrl,
} from "@/lib/webhooks/twilio-signature";
export async function managedDeliveryWebhook(request: Request, scope?: "customer-care") {
  const accountScope = scope ? inboundCustomerCareAccount() : null;
  if (scope && !accountScope) return new Response(null, { status: 503 });
  if (
    !scope &&
    process.env.MANAGED_SMS_PILOT_ENABLED !== "true" &&
    process.env.MANAGED_SMS_WEBHOOKS_ENABLED !== "true"
  )
    return new Response(null, { status: 503 });
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > 16384)
      return new Response(null, { status: 413 });
    const fields = new URLSearchParams(text),
      raw = Object.fromEntries(fields);
    if ([...new Set(fields.keys())].some((k) => fields.getAll(k).length !== 1))
      return new Response(null, { status: 400 });
    if (
      !/^AC[0-9a-f]{32}$/i.test(raw.AccountSid || "") ||
      !/^SM[0-9a-f]{32}$/i.test(raw.MessageSid || "")
    )
      return new Response(null, { status: 400 });
    if (
      ![
        "accepted",
        "queued",
        "sending",
        "sent",
        "delivered",
        "undelivered",
        "failed",
        "canceled",
      ].includes(raw.MessageStatus || "")
    )
      return new Response(null, { status: 400 });
    const from = normalizeE164(raw.From || "");
    const to = raw.To ? normalizeE164(raw.To) : null;
    if (!from || (raw.To && !to)) return new Response(null, { status: 400 });
    if (scope && (raw.AccountSid !== accountScope || from !== customerCareSender.number)) return new Response(null, { status: 403 });
    if (!scope && from === customerCareSender.number) return new Response(null, { status: 403 });
    // Routing hints select a credential only; a verified signature is required before any receipt or suppression.
    const assignment = db
      .from("isv_sms_assignments")
      .select("owner_id,id,phone_sid,messaging_service_sid")
      .eq("account_sid", raw.AccountSid)
      .eq("from_number", from)
      .eq("active", true);
    const matches = await (scope ? assignment.eq("owner_id", customerCareSender.ownerId) : assignment).limit(2);
    if (matches.error) return new Response(null, { status: 503 });
    if (matches.data?.length !== 1) return new Response(null, { status: 403 });
    const a = matches.data[0];
    if (scope && (a.phone_sid !== customerCareSender.phoneSid || a.messaging_service_sid !== null)) return new Response(null, { status: 403 });
    if (raw.MessagingServiceSid && raw.MessagingServiceSid !== a.messaging_service_sid) return new Response(null, { status: 403 });
    const token = await resolveCredential(a.owner_id, raw.AccountSid);
    if (
      !validateTwilioSignature(
        token,
        request.headers.get("x-twilio-signature") || "",
        twilioWebhookPublicUrl(request),
        raw,
      )
    )
      return new Response(null, { status: 403 });
    // Known message SIDs must belong to this exact workspace AND sender assignment.
    // Unknown signed SIDs may arrive before the send response; the existing receipt
    // RPC retains them without projecting a CRM message until the dispatch is known.
    const dispatches = await db.from("isv_sms_dispatches")
      .select("owner_id,assignment_id,phone")
      .eq("provider_sid", raw.MessageSid)
      .limit(2);
    if (dispatches.error) return new Response(null, { status: 503 });
    if (!dispatches.data || dispatches.data.length > 1) return new Response(null, { status: 403 });
    const dispatch = dispatches.data[0];
    if (dispatch && (dispatch.owner_id !== a.owner_id ||
      dispatch.assignment_id !== a.id ||
      (to && normalizeE164(dispatch.phone) !== to))) return new Response(null, { status: 403 });
    if(raw.ErrorCode==="21610" && ["failed","undelivered"].includes(raw.MessageStatus)){
      const hold=await db.rpc("isv_hold_unsubscribed",{
        p_owner:a.owner_id,p_assignment:a.id,p_key:null,p_sid:raw.MessageSid
      });
      if(hold.error||hold.data!==true)return new Response(null,{status:503});
    }
    const result = await db.rpc("isv_record_delivery", {
      p_owner: a.owner_id,
      p_assignment: a.id,
      p_sid: raw.MessageSid,
      p_status: raw.MessageStatus || "",
      p_hash: digest(
        JSON.stringify(
          Object.keys(raw)
            .sort()
            .map((k) => [k, raw[k]]),
        ),
      ),
    });
    return new Response(null, { status: result.error ? 503 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}

