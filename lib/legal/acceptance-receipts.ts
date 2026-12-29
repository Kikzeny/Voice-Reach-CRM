import "server-only";
import { createHash } from "node:crypto";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { apiError } from "@/lib/api-response";
import { CUSTOMER_POLICY_BUNDLE, type AcceptanceChallenge, type AcceptanceStage } from "./acceptance-contract";

export const ACCEPTANCE_BUNDLE_HASH = createHash("sha256").update(JSON.stringify(CUSTOMER_POLICY_BUNDLE)).digest("hex");
function binding(owner: string, stage: AcceptanceStage) {
  return createHash("sha256").update(JSON.stringify([owner, stage, ACCEPTANCE_BUNDLE_HASH])).digest("hex");
}
export function acceptanceChallenge(owner: string, stage: AcceptanceStage): AcceptanceChallenge {
  return { stage, bundleHash: ACCEPTANCE_BUNDLE_HASH, ownerBinding: binding(owner, stage) };
}
export function challengeMatches(owner: string, challenge: AcceptanceChallenge) {
  const expected = acceptanceChallenge(owner, challenge.stage);
  return challenge.bundleHash === expected.bundleHash && challenge.ownerBinding === expected.ownerBinding;
}
async function hasReceipt(owner: string, stage: AcceptanceStage) {
  const r = await db.from("customer_legal_acceptance_receipts")
    .select("accepted_at").eq("owner_id", owner).eq("actor_id", owner)
    .eq("stage", stage).eq("bundle_hash", ACCEPTANCE_BUNDLE_HASH).maybeSingle();
  if (r.error) throw new Error("Legal acceptance storage unavailable");
  return Boolean(r.data?.accepted_at);
}
/** The request cannot proceed to provider mutation until current, scoped assent is present. */
export async function checkCustomerAcceptance(owner: string, stage: AcceptanceStage, request?: Request) {
  const retryBinding = request?.headers.get("X-MyARI-Legal-Owner-Binding");
  if (retryBinding && retryBinding !== binding(owner, stage))
    return apiError("Your account or requested checkout changed. Review again.", { status: 409, code: "customer_terms_stale" });
  try {
    if (await hasReceipt(owner, stage)) return null;
    return apiError("Please review and accept the customer terms before continuing.", {
      status: 428, code: "customer_terms_required", details: acceptanceChallenge(owner, stage),
    });
  } catch {
    return apiError("Legal acceptance is temporarily unavailable. No billing change was made.", {
      status: 503, code: "customer_terms_unavailable",
    });
  }
}
export async function recordCustomerAcceptance(owner: string, challenge: AcceptanceChallenge) {
  if (!challengeMatches(owner, challenge)) return false;
  // The only trusted actor is the current authenticated owner. Timestamp is set
  // by PostgreSQL. INSERT-only: duplicates preserve the original receipt.
  const r = await db.from("customer_legal_acceptance_receipts").insert({
    owner_id: owner, actor_id: owner, stage: challenge.stage,
    bundle_hash: ACCEPTANCE_BUNDLE_HASH, bundle_version: CUSTOMER_POLICY_BUNDLE.version,
    bundle_snapshot: CUSTOMER_POLICY_BUNDLE, method: "explicit_checkbox_confirmation",
  });
  if (r.error && r.error.code !== "23505") throw new Error("Legal acceptance storage unavailable");
  return hasReceipt(owner, challenge.stage);
}
