import { subscriberThread } from "@/lib/messaging/isv/thread";
import { managedSetupAllowed } from "@/lib/messaging/setup-access";
import { OWNER_SMS_OWNER_ID } from "@/lib/messaging/owner-sms/store";
import { OWNER_SMS } from "@/lib/messaging/owner-sms/program";
import { agentCheckIn } from "@/lib/messaging/isv/agent-check-in";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { normalizeE164 } from "@/lib/communications/inbound";
import { isUuid } from "@/lib/contacts/is-uuid";
import { customerCareSender, customerCareStorageAllowed, customerCareBaseUrl } from "@/lib/messaging/isv/customer-care";
import { customerCareReview, reviewToken, submitCustomerCare } from "@/lib/messaging/isv/customer-care-send";
import { ServiceContext } from "@/lib/messaging/owner-sms/service-context";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { z } from "zod";

type Route = { params: Promise<{ id: string }> };
const unavailable = () => apiError("Customer Care history is temporarily unavailable.", { status: 503 });
const missing = () => apiError("Conversation not found.", { status: 404 });

export const GET = withApiHandler<Route>(async (_request, context) => {
  const owner = await requireUserId();
  const { id } = await context.params;
  if (owner!==OWNER_SMS_OWNER_ID && owner!==customerCareSender.ownerId && managedSetupAllowed(owner) && isUuid(id))
    return subscriberThread(owner,id);
  if (!customerCareStorageAllowed() || owner !== customerCareSender.ownerId || !isUuid(id)) return missing();

  const [contact, assignment] = await Promise.all([
    db.from("contacts").select("phone,dnc,opt_out_requested").eq("owner_id", owner).eq("id", id).maybeSingle(),
    db.from("isv_sms_assignments").select("id,business_id").eq("owner_id", owner)
      .eq("from_number", customerCareSender.number).eq("active", true).maybeSingle(),
  ]);
  if (contact.error || assignment.error) return unavailable();
  if (!contact.data || !assignment.data) return missing();

  const phone = normalizeE164(contact.data.phone ?? "");
  const [messages, suppression, read, dispatches, appointments, inquiries, transactions] = await Promise.all([
    db.from("isv_inbound_messages").select("message_sid,account_sid,body,kind,created_at")
      .eq("owner_id", owner).eq("assignment_id", assignment.data.id).eq("contact_id", id)
      .order("created_at", { ascending: false }).limit(50),
    phone
      ? db.from("communication_suppressions").select("phone")
          .eq("owner_id", owner).eq("phone", phone).eq("channel", "sms").limit(1)
      : Promise.resolve({ data: [], error: null }),
    db.from("customer_care_sms_reads").select("message_sid").eq("owner_id", owner).eq("contact_id", id),
    db.from("isv_sms_dispatches").select("operation_key,state,provider_sid,created_at")
      .eq("owner_id", owner).eq("assignment_id", assignment.data.id).eq("contact_id", id)
      .like("operation_key", "care:%").order("created_at", { ascending: false }).limit(50),
    db.from("calendar_events").select("id,starts_at").eq("owner_id", owner).eq("contact_id", id)
      .eq("metadata->>status", "scheduled").gte("starts_at", new Date().toISOString())
      .order("starts_at").limit(10),
    db.from("inbound_communications").select("id,received_at").eq("owner_id", owner).eq("contact_id", id)
      .eq("from_number", phone ?? "").eq("to_number", customerCareSender.number).eq("kind", "sms")
      .in("classification", ["Question", "Appointment request"])
      .order("received_at", { ascending: false }).limit(10),
    db.from("business_growth_records").select("id,updated_at").eq("owner_id", owner).eq("record_type", "revenue")
      .eq("payload->>contactId", id).in("payload->>status", ["pending", "closed"])
      .order("updated_at", { ascending: false }).limit(10),
  ]);
  if (messages.error || suppression.error) return unavailable();

  const rows = dispatches.data ?? [];
  const sids = rows.flatMap((row) => row.provider_sid ? [row.provider_sid] : []);
  const [stored, receipts, checkIn] = await Promise.all([
    rows.length ? db.from("customer_care_sms_messages").select("operation_key,body")
      .eq("owner_id", owner).in("operation_key", rows.map((r) => r.operation_key)) : { data: [], error: null },
    sids.length ? db.from("isv_webhook_receipts").select("event_sid,event_kind")
      .eq("owner_id", owner).in("event_sid", sids)
      .in("event_kind", ["delivery:delivered", "delivery:sent", "delivery:undelivered", "delivery:failed", "delivery:canceled"])
      : { data: [], error: null },
    agentCheckIn(owner, id, phone ?? "", assignment.data.business_id),
  ]);
  const recorded = new Set(read.data?.map((row) => row.message_sid));
  return apiOk({
    messages: (messages.data ?? []).map(({ account_sid: _account, ...message }) => ({
      ...message, unread: !read.error && !recorded.has(message.message_sid),
    })),
    historyAvailable: !dispatches.error && !stored.error && !receipts.error,
    canMarkRead: !read.error,
    outbound: rows.map((row) => {
      const events = receipts.data?.filter((e) => e.event_sid === row.provider_sid).map((e) => e.event_kind) ?? [];
      const delivered = events.includes("delivery:delivered");
      const failed = row.state === "failed" || row.state === "canceled" ||
        events.some((event) => ["delivery:failed", "delivery:undelivered", "delivery:canceled"].includes(event));
      return {
        id: row.operation_key, created_at: row.created_at,
        body: stored.data?.find((item) => item.operation_key === row.operation_key)?.body,
        status: delivered && failed ? "Conflicting delivery evidence" : delivered ? "Delivered"
          : failed ? "Failed" : events.includes("delivery:sent") ? "Sent"
          : row.state === "sent" ? "Submitted" : "Awaiting reconciliation",
      };
    }),
    options: [
      ...(phone === OWNER_SMS.phone && process.env.CUSTOMER_CARE_833_SEND_ENABLED === "test_only"
        ? [{purpose:"internal_home_search_qa",contextId:id,date:new Date().toISOString()}] : []),
      ...(checkIn ? [checkIn] : []),
      ...(appointments.data ?? []).map((row) => ({ purpose: "appointment_reminder", contextId: row.id, date: row.starts_at })),
      ...(inquiries.data ?? []).map((row) => ({ purpose: "inquiry_follow_up", contextId: row.id, date: row.received_at })),
      ...(transactions.data ?? []).map((row) => ({ purpose: "transaction_update", contextId: row.id, date: row.updated_at })),
    ],
    optedOut: contact.data.dnc || contact.data.opt_out_requested || !!suppression.data?.length,
  });
});

const CareContext = ServiceContext.extend({
  purpose: z.union([ServiceContext.shape.purpose, z.literal("agent_check_in"), z.literal("internal_home_search_qa")]),
});
const post = z.discriminatedUnion("action", [
  CareContext.extend({ action: z.literal("review") }),
  CareContext.extend({ action: z.literal("send"), confirmation: z.string().max(80) }),
  z.object({ action: z.literal("read"), messages: z.array(z.string().regex(/^SM[0-9a-f]{32}$/i)).min(1).max(50) }).strict(),
]);

export const POST = withApiHandler<Route>(async (request, context) => {
  const owner = await requireUserId();
  const { id: contactId } = await context.params;
  if (owner!==OWNER_SMS_OWNER_ID && owner!==customerCareSender.ownerId && managedSetupAllowed(owner) && isUuid(contactId)) {
    if (!process.env.APP_BASE_URL?.startsWith("https://") || request.headers.get("origin")!==new URL(process.env.APP_BASE_URL).origin ||
      !request.headers.get("content-type")?.startsWith("application/json")) return apiError("Invalid origin.",{status:403});
    const raw = await request.text();
    if(raw.length>1200)return apiError("Invalid request.",{status:400});
    const input=z.discriminatedUnion("action",[
      z.object({action:z.literal("send"),confirmation:z.string().regex(/^[0-9a-f]{64}$/),reply:z.string().trim().min(1).max(160).optional()}).strict(),
      z.object({action:z.literal("review"),reply:z.string().trim().min(1).max(160)}).strict(),
    ]).safeParse(await Promise.resolve().then(()=>JSON.parse(raw)).catch(()=>null));
    if(!input.success)return apiError("Check your reply and try again.",{status:400});
    return subscriberThread(owner,contactId,input.data.action==="send"?input.data.confirmation:undefined,input.data.reply);
  }
  if (!customerCareStorageAllowed() || owner !== customerCareSender.ownerId || !isUuid(contactId)) return missing();
  const origin = request.headers.get("origin");
  const expected = customerCareBaseUrl();
  if (!expected || origin !== expected || !request.headers.get("content-type")?.startsWith("application/json"))
    return apiError("Your request could not be verified.", { status: 403 });
  const raw = await request.text();
  if (raw.length > 6000) return apiError("Request is too large.", { status: 413 });
  let data: unknown;
  try { data = JSON.parse(raw); }
  catch { return apiError("Invalid Customer Care request.", { status: 400 }); }
  const input = post.parse(data);
  if (input.action === "read") {
    const assignment = await db.from("isv_sms_assignments").select("id").eq("owner_id", owner)
      .eq("from_number", customerCareSender.number).eq("active", true).maybeSingle();
    if (assignment.error) return unavailable();
    if (!assignment.data) return missing();
    const messages = await db.from("isv_inbound_messages").select("account_sid,message_sid")
      .eq("owner_id", owner).eq("assignment_id", assignment.data.id).eq("contact_id", contactId)
      .in("message_sid", input.messages);
    if (messages.error) return unavailable();
    if (messages.data?.length) {
      const result = await db.from("customer_care_sms_reads").upsert(
        messages.data.map((row) => ({ ...row, owner_id: owner, contact_id: contactId })),
        { ignoreDuplicates: true },
      );
      if (result.error) return unavailable();
    }
    return apiOk({});
  }
  try {
    const service = { ownerId: owner, contactId, purpose: input.purpose, contextId: input.contextId };
    if (input.action === "send") {
      const result = await submitCustomerCare(service, input.confirmation);
      return result.issue ? apiError(result.issue, { status: 409 }) : apiOk({ submitted: true });
    }
    const review = await customerCareReview(service);
    return apiOk({
      recipient: review.recipient, sender: customerCareSender.number, body: review.body,
      segments: review.segments, issue: review.issue,
      confirmation: review.issue ? null : reviewToken(review.hash),
    });
  } catch {
    return apiError("Customer Care could not verify this message. Refresh the contact and try reviewing it again.", { status: 409 });
  }
});

