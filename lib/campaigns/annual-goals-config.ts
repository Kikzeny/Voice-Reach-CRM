/** Dedicated private campaign pilot. No public owner identifiers or fallback credentials. */
export function annualGoalsConfig() {
  const encoded = process.env.ANNUAL_GOALS_TOKEN_KEY ?? "";
  const key = Buffer.from(encoded, "base64url");
  const origin = process.env.ANNUAL_GOALS_ORIGIN ?? "";
  const ownerId = process.env.ANNUAL_GOALS_KIKREALTY_OWNER_ID?.trim() ?? "";
  const campaignId = process.env.ANNUAL_GOALS_KIKREALTY_CAMPAIGN_ID?.trim() ?? "";
  let originValid = false;
  try { const u = new URL(origin); originValid = u.protocol === "https:" && u.origin === origin; } catch {}
  if (process.env.ANNUAL_GOALS_ENABLED !== "true" || !originValid || key.length !== 32 ||
    key.toString("base64url") !== encoded || !ownerId || ownerId.length > 128 ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId)) return null;
  return { key, origin, ownerId, campaignId };
}
