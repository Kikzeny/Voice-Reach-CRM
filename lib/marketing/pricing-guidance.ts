import { PLAN_OPTIONS, type PlanId } from "@/lib/billing/plans";

/** Presentation only; billing amounts and entitlements remain in billing configuration. */
export function pricingHighlights(id: PlanId): string[] {
  const plan = PLAN_OPTIONS.find((p) => p.id === id)!;
  if (id === "starter") return [2, 3, 4, 6].map((index) => plan.features[index]);
  if (id === "growth") {
    return [plan.features[0], plan.features[2], "Campaign and newsletter drafting", "Multi-step sequences with provider setup"];
  }
  if (id === "pro") {
    return [plan.features[0], plan.features[2], plan.features[4], "Single-user access today"];
  }
  return plan.features;
}

export function recommendPlan(contacts: number, users: number, sms: number) {
  if (
    ![contacts, users, sms].every(Number.isInteger) ||
    contacts < 0 ||
    users < 1 ||
    sms < 0
  )
    return null;
  const candidates = PLAN_OPTIONS.filter(
    (p) =>
      !p.contactSales &&
      (p.contactLimit === null || contacts <= p.contactLimit) &&
      users === 1,
  );
  // Choose the smallest plan covering entered monthly SMS volume without overages.
  const plan =
    candidates.find((p) => sms <= p.smsIncluded) ??
    PLAN_OPTIONS.find((p) => p.id === "team")!;
  const explanation = users > 1
    ? "Shared workspace access is in development. Contact us to discuss availability and your team’s requirements."
    : plan.contactSales
      ? "Your contact count or monthly SMS needs exceed the included self-service limits. Contact us to discuss custom volume."
      : `${plan.name} covers ${contacts.toLocaleString()} contacts for one user${sms ? `, with ${plan.smsIncluded.toLocaleString()} included SMS per month when sending is set up` : ""}. Review voicemail and email allowances in the comparison.`;
  return { plan, explanation };
}
