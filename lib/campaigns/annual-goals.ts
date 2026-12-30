/** Reusable annual real-estate goals selection. No I/O or consent changes. */
export const ANNUAL_GOALS = [
  { id: "buy", en: "Buy a home", es: "Comprar una vivienda", task: "Discuss buyer needs, timeline and property search" },
  { id: "sell", en: "Sell a property", es: "Vender una propiedad", task: "Discuss selling timeline and prepare listing consultation" },
  { id: "valuation", en: "Receive a complimentary home valuation", es: "Recibir una valoración gratuita de mi vivienda", task: "Confirm property address and prepare complimentary valuation" },
  { id: "investment", en: "Explore investment opportunities", es: "Explorar oportunidades de inversión", task: "Discuss investment property criteria and timeline" },
  { id: "rent_relocate", en: "Rent or relocate", es: "Alquilar o mudarme", task: "Discuss rental or relocation requirements" },
  { id: "market_updates", en: "Stay updated on the real estate market", es: "Mantenerme al día con el mercado inmobiliario", task: "Review requested market updates and existing email eligibility" },
] as const;
export type AnnualGoalId = typeof ANNUAL_GOALS[number]["id"];
export type AnnualGoalLanguage = "en" | "es";

export function parseAnnualGoals(input: unknown): AnnualGoalId[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > ANNUAL_GOALS.length) return null;
  if (input.some((id) => typeof id !== "string" || !ANNUAL_GOALS.some((goal) => goal.id === id))) return null;
  const selected = new Set(input);
  return ANNUAL_GOALS.filter((goal) => selected.has(goal.id)).map((goal) => goal.id);
}

/**
 * Deterministic mapping for the existing contact-note/task writer.
 * The caller MUST enforce recipient/contact/campaign ownership and opt-outs
 * in one transaction before committing tasks; this function never enrolls
 * contacts or grants consent, even for the market_updates choice.
 */
export function annualGoalFollowUps(input: unknown) {
  const goals = parseAnnualGoals(input);
  if (!goals) return null;
  return ANNUAL_GOALS.filter((goal) => goals.includes(goal.id)).map((goal) => ({
    goal: goal.id,
    title: goal.task,
    interest: goal.id,
    outboundAuthorized: false as const,
  }));
}
