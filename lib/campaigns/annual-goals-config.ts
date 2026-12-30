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
  // A second campaign must be explicitly configured, never alias the residential campaign.
  const commercialId = process.env.ANNUAL_GOALS_KIKREALTY_COMMERCIAL_CAMPAIGN_ID?.trim() ?? "";
  const financeAddress = process.env.ANNUAL_GOALS_COMMERCIAL_FINANCE_EMAIL?.trim() ?? "";
  const validCommercial = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commercialId)
    && commercialId.toLowerCase() !== campaignId.toLowerCase()
    && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(financeAddress);
  return { key, origin, ownerId, campaignId, commercialCampaignId: validCommercial ? commercialId : null,
    commercialFinanceEmail: validCommercial ? financeAddress : null };
}

/** Server-side scope selection: never trust the URL or a submitted audience. */
export function annualGoalsAudienceForBinding(
  config: NonNullable<ReturnType<typeof annualGoalsConfig>>,
  binding: { ownerId: string; campaignId: string }
): "residential" | "commercial" | null {
  if (binding.ownerId !== config.ownerId) return null;
  if (binding.campaignId === config.campaignId) return "residential";
  if (config.commercialCampaignId && binding.campaignId === config.commercialCampaignId) return "commercial";
  return null;
}
