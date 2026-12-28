import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { ConsentSubmission, ConsentReview } from "./types";
import { z } from "zod";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { normalizeE164 } from "@/lib/communications/inbound";
import { OWNER_SMS, OWNER_SMS_DISCLOSURES } from "./program";
export const OWNER_SMS_OWNER_ID = "user_3K3RSKGuUrGj35waMWovWke7S9K";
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
export const SUBMITTED = "OWNER_SMS_CONSENT_SUBMITTED";
export const REVIEWED = "OWNER_SMS_CONSENT_REVIEWED";
export const Submission = z
  .object({
    requestId: z.string().uuid(),
    phone: z.string().max(32),
    service: z.boolean(),
    marketing: z.boolean(),
    version: z.literal(OWNER_SMS.version),
    website: z.string().max(0).optional(),
  })
  .strict();
export type SubmissionBody = z.infer<typeof Submission>;
export function evidence(body: SubmissionBody) {
  const phone = normalizeE164(body.phone);
  if (!phone || !/^\+1\d{10}$/.test(phone)) throw Error("invalid_phone");
  const proof = {
    program: OWNER_SMS.slug,
    sender: OWNER_SMS.legalName,
    phone,
    service: body.service,
    marketing: body.marketing,
    version: OWNER_SMS.version,
    source: `https://www.myari.io${OWNER_SMS.path}`,
    disclosures: OWNER_SMS_DISCLOSURES,
    status:
      body.service || body.marketing ? "submitted_unverified" : "declined",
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
    entity_type: "owner_sms_consent",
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
    (body.service || body.marketing) &&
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
    consentSelected: body.service || body.marketing,
    sendingAuthorized: false,
    phoneControlVerified: false,
  };
}
/** Conservative transport policy: unclassified campaign/manual SMS requires marketing scope.
 * Existing contact consent, DNC, STOP, provider, registration and outbound gates still apply. */
export async function ownerSmsConsentIssue(owner: string, destination: string): Promise<string | null> {
  return reviewedScopeIssue(owner, destination, "marketing");
}
/** Service scope is never inferred from a free-text message. Used only after fixed-context validation. */
export async function ownerSmsServiceConsentIssue(owner: string, destination: string): Promise<string | null> {
  if (owner !== OWNER_SMS_OWNER_ID) return "Owner service program is not available for this workspace.";
  return reviewedScopeIssue(owner, destination, "service");
}
async function reviewedScopeIssue(
  owner: string, destination: string, scope: "service" | "marketing",
): Promise<string | null> {
  if (owner !== OWNER_SMS_OWNER_ID) return null;
  try {
    assertStorageEnvironment();
  } catch {
    return "Sender consent storage environment could not be verified.";
  }
  const phone = normalizeE164(destination);
  if (!phone) return "Sender-specific SMS consent could not be verified.";
  const submitted = await db
    .from("audit_logs")
    .select("id,metadata,created_at")
    .eq("owner_id", owner)
    .eq("action", SUBMITTED)
    .contains("metadata", { phone, program: OWNER_SMS.slug })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = submitted.data;
  if (
    submitted.error ||
    !row ||
    row.metadata?.[scope] !== true ||
    row.metadata?.version !== OWNER_SMS.version ||
    row.metadata?.sender !== OWNER_SMS.legalName
  )
    return `Reviewed sender-specific ${scope} SMS consent is required. Existing CRM consent alone is insufficient.`;
  // Revocation is monotonic for this receipt; a later stale approval cannot undo it.
  const terminal = await db
    .from("audit_logs")
    .select("id")
    .eq("owner_id", owner)
    .eq("action", REVIEWED)
    .eq("entity_id", row.id)
    .in("metadata->>decision", ["reject", "revoke"])
    .limit(1);
  const withdrawn = await db
    .from("audit_logs")
    .select("id")
    .eq("owner_id", owner)
    .eq("action", REVIEWED)
    .contains("metadata", {
      phone,
      program: OWNER_SMS.slug,
      decision: "revoke",
    })
    .gte("created_at", row.created_at)
    .limit(1);
  if (
    terminal.error ||
    withdrawn.error ||
    terminal.data?.length ||
    withdrawn.data?.length
  )
    return "SMS consent was rejected or withdrawn. New affirmative consent and evidence review are required.";
  const reviewed = await db
    .from("audit_logs")
    .select("metadata")
    .eq("owner_id", owner)
    .eq("action", REVIEWED)
    .eq("entity_id", row.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const proof = reviewed.data?.metadata;
  if (
    reviewed.error ||
    proof?.verified !== true ||
    proof?.scopes?.[scope] !== true ||
    proof?.digest !== row.metadata.digest ||
    proof?.phone !== phone
  )
    return "This SMS consent submission requires verified supporting evidence before sending.";
  return null;
}
export async function reviewSubmission(
  actor: string,
  body: {
    receiptId: string;
    verified: boolean;
    method: string;
    reference: string;
    decision?: "approve" | "reject" | "revoke";
    scopes?: { service: boolean; marketing: boolean };
    operationId?: string;
  },
) {
  if (actor !== OWNER_SMS_OWNER_ID) throw Error("forbidden");
  assertStorageEnvironment();
  const result = await db
    .from("audit_logs")
    .select("metadata,created_at")
    .eq("owner_id", actor)
    .eq("action", SUBMITTED)
    .eq("id", body.receiptId)
    .maybeSingle();
  if (result.error) throw Error("storage_unavailable");
  if (!result.data) throw Error("not_found");
  const decision = body.decision ?? (body.verified ? "approve" : "reject");
  const scopes =
    decision === "approve"
      ? (body.scopes ?? {
          service: result.data.metadata.service === true,
          marketing: result.data.metadata.marketing === true,
        })
      : { service: false, marketing: false };
  if (decision === "approve") {
    if (
      !body.verified ||
      body.method === "not_verified" ||
      (!scopes.service && !scopes.marketing) ||
      (scopes.service && !result.data.metadata.service) ||
      (scopes.marketing && !result.data.metadata.marketing)
    )
      throw Error("invalid_scope");
    const latest = await db
      .from("audit_logs")
      .select("id")
      .eq("owner_id", actor)
      .eq("action", SUBMITTED)
      .contains("metadata", {
        phone: result.data.metadata.phone,
        program: OWNER_SMS.slug,
      })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    const terminal = await db
      .from("audit_logs")
      .select("id")
      .eq("owner_id", actor)
      .eq("action", REVIEWED)
      .eq("entity_id", body.receiptId)
      .in("metadata->>decision", ["reject", "revoke"])
      .limit(1);
    const withdrawn = await db
      .from("audit_logs")
      .select("id")
      .eq("owner_id", actor)
      .eq("action", REVIEWED)
      .contains("metadata", {
        phone: result.data.metadata.phone,
        program: OWNER_SMS.slug,
        decision: "revoke",
      })
      .gte("created_at", result.data.created_at)
      .limit(1);
    if (latest.error || terminal.error || withdrawn.error)
      throw Error("storage_unavailable");
    if (
      latest.data?.id !== body.receiptId ||
      terminal.data?.length ||
      withdrawn.data?.length
    )
      throw Error("new_submission_required");
  } else if (body.verified) throw Error("invalid_scope");
  const metadata = {
    actor,
    verified: decision === "approve",
    decision,
    method: body.method,
    reference: body.reference,
    scopes,
    digest: result.data.metadata.digest,
    phone: result.data.metadata.phone,
    program: OWNER_SMS.slug,
    sendingAuthorized: false,
  };
  const operationId = body.operationId ?? randomUUID();
  const written = await db.from("audit_logs").insert({
    id: operationId,
    owner_id: actor,
    action: REVIEWED,
    entity_type: "owner_sms_consent",
    entity_id: body.receiptId,
    metadata,
  });
  if (written.error?.code === "23505") {
    const prior = await db
      .from("audit_logs")
      .select("metadata,entity_id")
      .eq("owner_id", actor)
      .eq("action", REVIEWED)
      .eq("id", operationId)
      .maybeSingle();
    if (
      prior.error ||
      prior.data?.entity_id !== body.receiptId ||
      !isDeepStrictEqual(prior.data?.metadata, metadata)
    )
      throw Error("request_conflict");
  } else if (written.error) throw Error("storage_unavailable");
  return { saved: true, sendingAuthorized: false };
}

function historyRecord(row: {
  id: string;
  created_at: string;
  metadata: Record<string, unknown>;
}): ConsentReview {
  const m = row.metadata;
  const scopes = m.scopes as
    | { service?: boolean; marketing?: boolean }
    | undefined;
  return {
    id: row.id,
    createdAt: row.created_at,
    decision: (m.decision ??
      (m.verified ? "approve" : "reject")) as ConsentReview["decision"],
    verified: m.verified === true,
    method: String(m.method ?? ""),
    reference: String(m.reference ?? ""),
    scopes: {
      service: scopes?.service === true,
      marketing: scopes?.marketing === true,
    },
  };
}
export async function listOwnerSmsSubmissions(actor: string, page: number) {
  if (actor !== OWNER_SMS_OWNER_ID) throw Error("forbidden");
  assertStorageEnvironment();
  const r = await db
    .from("audit_logs")
    .select("id,metadata,created_at")
    .eq("owner_id", actor)
    .eq("action", SUBMITTED)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * 25, page * 25 + 24);
  if (r.error) throw Error("storage_unavailable");
  const rows = r.data ?? [];
  if (!rows.length) return { submissions: [], page, hasNext: false };
  const reviews = await db
    .from("audit_logs")
    .select("id,metadata,created_at,entity_id")
    .eq("owner_id", actor)
    .eq("action", REVIEWED)
    .in(
      "entity_id",
      rows.map((x) => x.id),
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(501);
  if (reviews.error) throw Error("storage_unavailable");
  const overflow = (reviews.data?.length ?? 0) > 500;
  const submissions: ConsentSubmission[] = await Promise.all(
    rows.map(async (row) => {
      const m = row.metadata;
      const latest = await db
        .from("audit_logs")
        .select("id")
        .eq("owner_id", actor)
        .eq("action", SUBMITTED)
        .contains("metadata", { phone: m.phone, program: OWNER_SMS.slug })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      const withdrawn = await db
        .from("audit_logs")
        .select("id")
        .eq("owner_id", actor)
        .eq("action", REVIEWED)
        .contains("metadata", {
          phone: m.phone,
          program: OWNER_SMS.slug,
          decision: "revoke",
        })
        .gte("created_at", row.created_at)
        .limit(1);
      if (latest.error || withdrawn.error) throw Error("storage_unavailable");
      const history = (reviews.data ?? [])
        .filter((x) => x.entity_id === row.id)
        .map(historyRecord);
      const current = history[0];
      const selected = {
        service: m.service === true,
        marketing: m.marketing === true,
      };
      let status: ConsentSubmission["status"] = overflow
        ? "unavailable"
        : latest.data?.id !== row.id
          ? "superseded"
          : withdrawn.data?.length ||
              history.some((x) => x.decision === "revoke")
            ? "revoked"
            : history.some((x) => x.decision === "reject")
              ? "rejected"
              : !selected.service && !selected.marketing
                ? "declined"
                : current?.verified
                  ? "approved"
                  : "pending";
      if (overflow) status = "unavailable";
      return {
        id: row.id,
        createdAt: row.created_at,
        phone: String(m.phone),
        version: String(m.version),
        source: String(m.source),
        selected,
        disclosures: {
          service: String(m.disclosures?.service ?? ""),
          marketing: String(m.disclosures?.marketing ?? ""),
        },
        status,
        reviewedScopes:
          status === "approved"
            ? current.scopes
            : { service: false, marketing: false },
        history: history.slice(0, 10),
      };
    }),
  );
  return {
    submissions,
    page,
    hasNext: rows.length === 25,
    historyLimited: overflow,
  };
}
export async function ownerSmsHistory(
  actor: string,
  receiptId: string,
  page: number,
) {
  if (actor !== OWNER_SMS_OWNER_ID) throw Error("forbidden");
  assertStorageEnvironment();
  const exists = await db
    .from("audit_logs")
    .select("id")
    .eq("owner_id", actor)
    .eq("action", SUBMITTED)
    .eq("id", receiptId)
    .maybeSingle();
  if (exists.error) throw Error("storage_unavailable");
  if (!exists.data) throw Error("not_found");
  const r = await db
    .from("audit_logs")
    .select("id,metadata,created_at")
    .eq("owner_id", actor)
    .eq("action", REVIEWED)
    .eq("entity_id", receiptId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * 25, page * 25 + 24);
  if (r.error) throw Error("storage_unavailable");
  return {
    history: (r.data ?? []).map(historyRecord),
    page,
    hasNext: (r.data?.length ?? 0) === 25,
  };
}
