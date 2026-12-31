import { annualGoalsAudienceForBinding, type annualGoalsConfig } from "./annual-goals-config";
import { parseAnnualGoalsForAudience } from "./annual-goals";
import { sealAnnualGoalBinding, type AnnualGoalBinding } from "./annual-goals-token";

/** For an already-eligible recipient only; provider acceptance and database
 *  audience/consent checks remain the caller's responsibility. Never issue links
 *  for a draft/mock/unknown campaign or use this to infer permission to send. */
export function createAnnualGoalsLink(
  config: NonNullable<ReturnType<typeof annualGoalsConfig>>,
  binding: AnnualGoalBinding, goal: unknown, ttlMs: number, now = Date.now()
): string | null {
  const audience = annualGoalsAudienceForBinding(config, binding);
  if (!audience || typeof goal !== "string" || !parseAnnualGoalsForAudience([goal], audience)) return null;
  const url = new URL("/resources/kikrealty-2027-goals", config.origin);
  if (audience === "commercial") url.searchParams.set("audience", "commercial");
  url.hash = new URLSearchParams({ token: sealAnnualGoalBinding(binding, config.key, ttlMs, now), goal }).toString();
  return url.toString();
}
