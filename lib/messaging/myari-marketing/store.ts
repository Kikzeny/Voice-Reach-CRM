import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { normalizeE164 } from "@/lib/communications/inbound";
import { MYARI_SMS, MYARI_SMS_DISCLOSURE } from "./program";
import { INTERNAL_IDS } from "@/lib/billing/internal/policy";
const OWNER_SMS_OWNER_ID = INTERNAL_IDS[1];
function assertStorageEnvironment() {
  const expected =
    process.env.VERCEL_ENV === "production"
      ? "qlochlyyimulyzzrzyac.supabase.co"
      : "jojgdfpmaxvbhobjrsbm.supabase.co";
  let host = "";
  try {
    host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").hostname;
  } catch {}
  if (host !== expected) throw Error("storage_environment_mismatch");
}
export const SUBMITTED = "MYARI_MARKETING_CONSENT_SUBMITTED";
export const Submission = z
  .object({
    requestId: z.string().uuid(),
    phone: z.string().max(32),
    marketing: z.boolean(),
    version: z.literal(MYARI_SMS.version),
    website: z.string().max(0).optional(),
  })
  .strict();
export type SubmissionBody = z.infer<typeof Submission>;
export function evidence(body: SubmissionBody) {
  const phone = normalizeE164(body.phone);
  if (!phone || !/^\+1\d{10}$/.test(phone)) throw Error("invalid_phone");
  const proof = {
    program: MYARI_SMS.slug,
    sender: MYARI_SMS.legalName,
    brand: MYARI_SMS.brand,
    phone,
    marketing: body.marketing,
    version: MYARI_SMS.version,
    source: `https://www.myari.io${MYARI_SMS.path}`,
    disclosures: { marketing: MYARI_SMS_DISCLOSURE },
    status:
      body.marketing ? "submitted_unverified" : "declined",
    phoneControlVerified: false,
    sendingAuthorized: false,
  };
  return {
    ...proof,
    digest: createHash("sha256").update(JSON.stringify(proof)).digest("hex"),
  };
}
export async function recordSubmission(body: SubmissionBody) {
  assertStorageEnvironment();
  const metadata = evidence(body);
  const row = {
    id: body.requestId,
    owner_id: OWNER_SMS_OWNER_ID,
    action: SUBMITTED,
    entity_type: "myari_marketing_sms_consent",
    entity_id: body.requestId,
    metadata,
  };
  const recent = await db
    .from("audit_logs")
    .select("id")
    .eq("owner_id", OWNER_SMS_OWNER_ID)
    .eq("action", SUBMITTED)
    .contains("metadata", { phone: metadata.phone })
    .gte("created_at", new Date(Date.now() - 60000).toISOString())
    .limit(4);
  if (recent.error) throw Error("storage_unavailable");
  // Bound ordinary repeated submissions. Infrastructure rate limits are still required for abuse.
  if (
    (body.marketing) &&
    (recent.data ?? []).length >= 4 &&
    !recent.data.some((x) => x.id === body.requestId)
  )
    throw Error("rate_limited");
  const saved = await db.from("audit_logs").insert(row);
  if (saved.error?.code === "23505") {
    const previous = await db
      .from("audit_logs")
      .select("metadata")
      .eq("owner_id", OWNER_SMS_OWNER_ID)
      .eq("action", SUBMITTED)
      .eq("id", body.requestId)
      .maybeSingle();
    if (previous.error || previous.data?.metadata?.digest !== metadata.digest)
      throw Error("request_conflict");
  } else if (saved.error) throw Error("storage_unavailable");
  return {
    receiptId: body.requestId,
    saved: true,
    consentSelected: body.marketing,
    sendingAuthorized: false,
    phoneControlVerified: false,
  };
}
