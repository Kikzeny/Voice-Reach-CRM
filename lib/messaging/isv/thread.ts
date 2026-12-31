import "server-only";
import { apiOk, apiError } from "@/lib/api-response";
import { normalizeE164 } from "@/lib/communications/inbound";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { twilioProvider } from "@/lib/providers/twilio";
import { authorizeLiveOutbound } from "@/lib/providers/send-authorization";
import { assignmentForOwner, digest } from "./service";
import { publicProgram, smsQuote, serviceUsage } from "./subscriber";
import { serviceReply } from "./service-reply";
import { smsSegments } from "../managed-policy";
import { readMessagingSetup } from "../setup-store";

export async function subscriberThread(
  owner: string,
  id: string,
  confirmation?: string,
  reply?: string,
) {
  const a = await assignmentForOwner(owner);
  const contact = await db
    .from("contacts")
    .select("phone,dnc,opt_out_requested")
    .eq("owner_id", owner)
    .eq("id", id)
    .maybeSingle();
  if (
    !a ||
    a.registration_kind !== "a2p_10dlc" ||
    a.approved_purpose !== "service" ||
    !a.campaign_sid ||
    contact.error ||
    !contact.data
  )
    return apiError("Conversation not found.", { status: 404 });
  const phone = normalizeE164(contact.data.phone || "");
  const [program, saved, consent, managed, blocked, inbound, sent] =
    await Promise.all([
      publicProgram(a.business_id),
      readMessagingSetup(owner),
      db
        .from("isv_sms_consent")
        .select(
          "id,source,status,captured_at,proof_reference,disclosure_version",
        )
        .eq("owner_id", owner)
        .eq("business_id", a.business_id)
        .eq("contact_id", id)
        .eq("phone", phone || "")
        .eq("campaign_sid", a.campaign_sid)
        .eq("purpose", "service")
        .order("captured_at", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      db
        .from("isv_sms_suppressions")
        .select("phone")
        .eq("owner_id", owner)
        .eq("business_id", a.business_id)
        .eq("phone", phone || "")
        .limit(1),
      db
        .from("communication_suppressions")
        .select("phone")
        .eq("owner_id", owner)
        .eq("phone", phone || "")
        .eq("channel", "sms")
        .limit(1),
      db
        .from("isv_inbound_messages")
        .select("message_sid,body,kind,preference,created_at")
        .eq("owner_id", owner)
        .eq("assignment_id", a.id)
        .eq("contact_id", id)
        .eq("phone", phone || "")
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("isv_sms_dispatches")
        .select("operation_key,service_body,state,provider_sid,created_at")
        .eq("owner_id", owner)
        .eq("assignment_id", a.id)
        .eq("contact_id", id)
        .eq("phone", phone || "")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
  if ([managed, blocked, inbound, sent, consent].some((x) => x.error))
    return apiError("SMS status unavailable. Refresh before sending.", {
      status: 503,
    });
  const rows = sent.data ?? [],
    messages = inbound.data ?? [],
    grant = consent.data;
  const sids = rows.flatMap((r) => (r.provider_sid ? [r.provider_sid] : []));
  const receipts = sids.length
    ? await db
        .from("isv_webhook_receipts")
        .select("event_sid,event_kind")
        .eq("owner_id", owner)
        .eq("account_sid", a.account_sid)
        .in("event_sid", sids)
    : { data: [], error: null };
  const outbound = rows.map((r) => {
    const events =
      receipts.data
        ?.filter((x) => x.event_sid === r.provider_sid)
        .map((x) => x.event_kind) ?? [];
    const failed =
      ["failed", "canceled"].includes(r.state) ||
      events.some((e) =>
        [
          "delivery:failed",
          "delivery:undelivered",
          "delivery:canceled",
        ].includes(e),
      );
    return {
      id: r.operation_key,
      created_at: r.created_at,
      body: r.service_body,
      status: events.includes("delivery:delivered")
        ? failed
          ? "Conflicting delivery evidence"
          : "Delivered"
        : failed
          ? "Failed"
          : events.includes("delivery:sent")
            ? "Sent"
            : r.state === "sent"
              ? "Submitted"
              : "Awaiting reconciliation",
    };
  });
  const optedOut = !!(
    managed.data?.length ||
    blocked.data?.length ||
    contact.data.dnc ||
    contact.data.opt_out_requested
  );
  const quote = saved && smsQuote(owner, saved.version);
  const isReply =
    messages[0]?.kind === "reply" &&
    !messages[0].preference &&
    Date.parse(messages[0].created_at) > Date.parse(grant?.captured_at || "") &&
    !/^(START|UNSTOP|JOIN|HELP)\b/i.test(messages[0].body.trim());
  if (
    reply !== undefined &&
    (!isReply ||
      !reply.trim() ||
      reply.length > 160 ||
      /[\r\n]|https?:|www\.|\b[\w-]+\.[a-z]{2,}\b|(?:\d[ ().+-]*){7}|\b(?:promo|discount|sale|coupon|subscribe|limited offer|special offer|buy now)\b/i.test(
        reply,
      ))
  )
    return apiError(
      "Reply directly to the latest service question without promotions, links or phone numbers.",
      { status: 400 },
    );
  const body = program
    ? program.name +
      (reply
        ? ": " + reply.trim() + " Reply STOP to opt out or HELP for help."
        : isReply
          ? ": Thanks for your reply. How else can we help? Reply STOP to opt out or HELP for help."
          : ": How can we help you today? Reply STOP to opt out or HELP for help.")
    : "";
  const segments = smsSegments(body);
  if (reply && segments !== 1)
    return apiError(
      "Shorten the reply to one segment including your business name and opt-out text.",
      { status: 400 },
    );
  const used = quote ? await serviceUsage(owner) : null;
  const charge = quote ? (quote.outbound + quote.carrier) * segments : 0;
  const key =
    "service-" +
    digest(
      JSON.stringify([
        a.id,
        id,
        phone,
        grant?.id,
        messages.find(
          (m) =>
            m.kind === "reply" &&
            !m.preference &&
            !/^(START|UNSTOP|JOIN|HELP)\b/i.test(m.body.trim()),
        )?.message_sid,
      ]),
    );
  const review = digest(JSON.stringify([key, body, quote, a.from_number]));
  const latest = messages.find((m) => m.preference);
  let issue = !phone
    ? "Add a valid mobile number to this contact."
    : optedOut
      ? latest?.preference === "stopped"
        ? "Only the recipient can restart service texts. They can text START or UNSTOP to " +
          a.from_number +
          ". Other restrictions still apply."
        : "Permission is still restricted. Check the contact’s do-not-contact and consent settings. A restart cannot override other opt-outs."
      : !program || !saved
        ? "Check your registered service sender and verification status in Messaging settings."
        : grant?.status === "revoked"
          ? "Permission was withdrawn. Do not send until new permission is documented."
          : grant?.status !== "granted" ||
              grant.source !== "handset_service_v1" ||
              grant.disclosure_version !== "service-v1:" + saved.version
            ? "Share your service opt-in form outside SMS. Your contact confirms from this phone."
            : receipts.error ||
                rows.some((r) => ["dispatching", "unknown"].includes(r.state))
              ? "Delivery is unresolved. Refresh the conversation before sending."
              : rows.some((r) => r.operation_key === key)
                ? "Service check-in already submitted. Wait for a reply."
                : !a.messaging_enabled ||
                    process.env.MANAGED_SMS_PILOT_ENABLED !== "true" ||
                    process.env.ALLOW_LIVE_OUTBOUND !== "true" ||
                    process.env.DELIVERY_EVIDENCE_ENABLED !== "true"
                  ? "Permission recorded. Sending is paused. Check Messaging settings."
                  : !quote ||
                      used === null ||
                      charge <= 0 ||
                      used + charge > quote.limit
                    ? "Check your active SMS rates and available spending limit."
                    : segments !== 1
                      ? "The service message exceeds one segment. Check your business display name."
                      : "";
  if (
    !issue &&
    (!grant?.proof_reference ||
      !grant?.captured_at ||
      !(Date.parse(grant.captured_at) <= Date.now()))
  )
    issue = "Check the service consent receipt before sending.";
  const request =
    !issue && phone && saved && quote && grant
      ? serviceReply(
          {
            channel: "sms",
            ownerId: owner,
            contactId: id,
            from: a.from_number,
            to: phone,
            body,
            campaignId: "service-reply",
            recipientId: id,
            idempotencyKey: key,
          },
          {
            assignment: a.id,
            consent: grant.id,
            captured: grant.captured_at,
            proof: grant.proof_reference,
            version: saved.version,
            charge,
            limit: quote.limit,
            expires: quote.expires,
          },
        )
      : null;
  if (request) issue = (await authorizeLiveOutbound(request))[0] || "";
  if (confirmation !== undefined) {
    if (!request || issue || confirmation !== review)
      return apiError(
        issue || "Conversation changed. Refresh to check the message.",
        { status: 409 },
      );
    const result = await twilioProvider.send(request);
    return result.ok
      ? apiOk({ submitted: true })
      : apiError(result.error || "Check delivery before trying again.", {
          status: 409,
        });
  }
  return apiOk({
    messages,
    outbound,
    optedOut,
    historyAvailable: !receipts.error,
    canMarkRead: false,
    options: [],
    subscriber: {
      sender: a.from_number,
      isReply,
      issue,
      link: !optedOut && program ? "/b/sms/" + a.business_id : null,
      preview:
        request && !issue ? { body, confirmation: review, charge } : null,
    },
  });
}
