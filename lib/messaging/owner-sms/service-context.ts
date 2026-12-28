import "server-only";
import { z } from "zod";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { normalizeE164 } from "@/lib/communications/inbound";
import { OWNER_SMS } from "./program";

export const ServiceContext = z.object({
  purpose: z.enum(["appointment_reminder", "inquiry_follow_up", "transaction_update"]),
  contextId: z.string().uuid(),
}).strict();
export type OwnerServiceContext = z.infer<typeof ServiceContext>;

/** Fixed server templates only. Never copy client-supplied message content or record descriptions. */
export async function renderOwnerServiceMessage(input: OwnerServiceContext & {ownerId:string;contactId:string}, phone:string, now=Date.now()) {
  let content:string,contextVersion:string;
  if(input.purpose==="appointment_reminder") {
    const event=await db.from("calendar_events").select("contact_id,starts_at,metadata")
      .eq("owner_id",input.ownerId).eq("id",input.contextId).maybeSingle();
    const start=Date.parse(event.data?.starts_at || "");
    if(event.error || event.data?.contact_id!==input.contactId || event.data.metadata?.status!=="scheduled" ||
        !event.data.metadata?.version || !Number.isFinite(start) || start<now || start-now>30*86400000)
      throw Error("appointment_context_unavailable");
    // No client title, description, listing URL, offer or arbitrary message is copied.
    content=`Reminder: your requested real estate appointment is scheduled for ${new Date(start).toISOString()} (UTC).`;
    contextVersion=String(event.data.metadata.version);
  } else if(input.purpose==="inquiry_follow_up") {
    const inquiry=await db.from("inbound_communications").select("contact_id,from_number,kind,status,classification,received_at,provider_id,to_number")
      .eq("owner_id",input.ownerId).eq("id",input.contextId).maybeSingle();
    const created=Date.parse(inquiry.data?.received_at || "");
    if(inquiry.error || inquiry.data?.contact_id!==input.contactId || inquiry.data.kind!=="sms" || inquiry.data.status!=="received" ||
        inquiry.data.to_number!=="+18339977884" || normalizeE164(inquiry.data.from_number || "")!==phone ||
       !["Question","Appointment request"].includes(inquiry.data.classification || "") ||
       !/^SM[0-9a-f]{32}$/i.test(inquiry.data.provider_id || "") || !Number.isFinite(created) || created>now || now-created>30*86400000)
      throw Error("inquiry_context_unavailable");
    content="Following up on your real estate inquiry. Please contact Kikzeny if you still need assistance.";
    contextVersion=String(inquiry.data.provider_id);
  } else {
    const transaction=await db.from("business_growth_records").select("record_type,payload,version")
      .eq("owner_id",input.ownerId).eq("id",input.contextId).maybeSingle();
    const record=transaction.data;
    if(transaction.error || record?.record_type!=="revenue" || record.payload?.contactId!==input.contactId || record.payload?.currency!=="USD" || typeof record.payload.reference!=="string" || record.payload.reference.trim().length<3 ||
       !["pending","closed"].includes(record.payload?.status || "") ||
       (record.payload.status==="closed" && (record.payload.actualConfirmed!==true || !Number.isFinite(Date.parse(record.payload.actualCloseDate || "")) || Date.parse(record.payload.actualCloseDate)>now)) ||
       !Number.isInteger(record.version) || record.version<1)
      throw Error("transaction_context_unavailable");
    content=`Your recorded real estate transaction status is ${record.payload.status==="pending"?"pending closing":"closed"}. Contact Kikzeny for details.`;
    contextVersion=String(record.version);
  }
  const body=`${OWNER_SMS.legalName}: ${content} Reply STOP to opt out or HELP for help.`;
  return {body,contextVersion};
}
