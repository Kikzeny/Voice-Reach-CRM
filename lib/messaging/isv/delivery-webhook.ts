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
    if (scope && (raw.AccountSid !== accountScope || normalizeE164(raw.From || "") !== customerCareSender.number)) return new Response(null, { status: 403 });
    const assignment = db
      .from("isv_sms_assignments")
      .select("owner_id,id,phone_sid,messaging_service_sid")
      .eq("account_sid", raw.AccountSid)
      .eq("active", true);
    const a = await (scope ? assignment.eq("owner_id", customerCareSender.ownerId).eq("from_number", customerCareSender.number) : assignment).maybeSingle();
    if (a.error || !a.data || (scope && (a.data.phone_sid!==customerCareSender.phoneSid || a.data.messaging_service_sid!==null))) return new Response(null, { status: 403 });
    const token = await resolveCredential(a.data.owner_id, raw.AccountSid);
    if (
      !validateTwilioSignature(
        token,
        request.headers.get("x-twilio-signature") || "",
        twilioWebhookPublicUrl(request),
        raw,
      )
    )
      return new Response(null, { status: 403 });
    if(raw.ErrorCode==="21610" && ["failed","undelivered"].includes(raw.MessageStatus)){
      const hold=await db.rpc("isv_hold_unsubscribed",{
        p_owner:a.data.owner_id,p_assignment:a.data.id,p_key:null,p_sid:raw.MessageSid
      });
      if(hold.error||hold.data!==true)return new Response(null,{status:503});
    }
    const result = await db.rpc("isv_record_delivery", {
      p_owner: a.data.owner_id,
      p_assignment: a.data.id,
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

