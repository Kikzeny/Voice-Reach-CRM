import { planById } from "../billing/plans";

export const offers = [
  {
    name: "MyARI Standard Starter",
    monthly: planById("starter")!.price,
    setup: 0,
    url: "https://www.myari.io/pricing",
    fit: "One agent tracking tasks and up to 1,000 contacts. Compare Growth if you need newsletters.",
  },
  {
    name: "MyARI Standard Growth",
    monthly: planById("growth")!.price,
    setup: 0,
    url: "https://www.myari.io/pricing",
    fit: "One agent preparing campaigns and newsletters with up to 5,000 contacts. Confirm channel availability before planning delivery.",
  },
  {
    name: "Wise Agent",
    monthly: 49,
    setup: 0,
    url: "https://wiseagent.com/pricing.asp",
    fit: "Consider it for 24/7 support and complimentary onboarding. Month-to-month and a $499 annual option are listed. Check individual access needs before adding teammates.",
  },
  {
    name: "Follow Up Boss Grow",
    monthly: 69,
    setup: 0,
    url: "https://www.followupboss.com/pricing",
    fit: "Compare lead routing for multiple sources. Grow is priced per user. Calling can add cost.",
  },
  {
    name: "Realvolve Professional",
    monthly: 79,
    setup: 199,
    url: "https://www.realvolve.com/",
    fit: "Consider repeatable transaction workflows. Include the $199 Smart Launch fee and ask about additional users. Annual pricing is separate.",
  },
  {
    name: "HighLevel Starter",
    monthly: 97,
    setup: 0,
    url: "https://www.gohighlevel.com/pricing",
    fit: "Consider three sub-accounts for different businesses. Check usage fees and the time needed to configure workflows.",
  },
  {
    name: "Top Producer Pro",
    monthly: 98,
    setup: 0,
    url: "https://www.topproducer.com/pricing",
    fit: "Compare transaction management and branded MLS reports. Verify board coverage and the term for this per-user rate.",
  },
  {
    name: "Real Geeks Platform",
    monthly: 399,
    setup: 500,
    url: "https://www.realgeeks.com/real-geeks-pricing",
    fit: "Consider an integrated website and CRM for up to two users. Include $500 setup and price lead generation separately.",
  },
];
export function leadsRequired(deals: number, rateBps: number) {
  if (
    !Number.isSafeInteger(deals) ||
    deals < 0 ||
    deals > 1000000 ||
    !Number.isInteger(rateBps) ||
    rateBps < 1 ||
    rateBps > 10000
  )
    return null;
  return Math.ceil((deals * 10000) / rateBps);
}
export function scheduleDate(iso: string, days: number) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return "";
  const d = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== iso)
    return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toLocaleDateString("en-US", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
