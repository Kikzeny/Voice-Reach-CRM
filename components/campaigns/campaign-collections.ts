const collections = [
  {
    match: /past client|anniversary|homeowner|housewarming/,
    label: "Past Client Nurture",
    description: "Cultivate lasting relationships that lead to referrals and repeat business.",
    statement: "Stay connected. Create opportunities.",
    focus: "center",
    hero: "/brand/campaigns/editorial/welcome-entrance.webp",
    editorial: "/brand/campaigns/editorial/garden-flowers.webp",
  },
  {
    match: /luxury|estate collection|high end/,
    label: "Luxury Real Estate",
    description:
      "Considered outreach for exceptional properties and discerning clients.",
    statement: "Extraordinary properties. Exceptional experiences.",
    focus: "center",
    hero: "/brand/heroes/dashboard.jpg",
    editorial: "/brand/final-cta-lifestyle.png",
  },
  {
    match: /open house|property tour|showing follow/,
    label: "Open House Follow-Up",
    description: "Continue the conversation with guests after their visit.",
    statement: "Turn first impressions into lasting connections.",
    focus: "center",
    hero: "/brand/campaigns/editorial/open-house-entry.webp",
    editorial: "/brand/heroes/activity-workspace.png",
  },
  {
    match: /new construction|new build|builder|development/,
    label: "New Construction",
    description: "Help clients navigate the choices that shape their new home.",
    statement: "Beautiful beginnings, thoughtfully guided.",
    focus: "center",
    hero: "/brand/heroes/properties-hero.png",
    editorial: "/brand/heroes/tasks-home-office.png",
  },
  {
    match: /commercial|office|investment property/,
    label: "Commercial Real Estate",
    description:
      "Build professional relationships through timely, relevant outreach.",
    statement: "Build connections. Create possibilities.",
    focus: "center",
    hero: "/brand/campaigns/editorial/commercial-skyline.webp",
    editorial: "/brand/campaigns/editorial/walnut-office.webp",
  },
  {
    match: /reactivat|reengag|re engag|win back|cold lead/,
    label: "Lead Reactivation",
    description: "Give familiar contacts a genuine reason to reconnect.",
    statement: "Every connection holds new potential.",
    focus: "center",
    hero: "/brand/heroes/tasks-home-office.png",
    editorial: "/brand/heroes/calendar-faith.jpg",
  },
  {
    match: /referral|thank you|client appreciation/,
    label: "Referral Campaigns",
    description: "Show your appreciation and make introductions feel natural.",
    statement: "Meaningful relationships open new doors.",
    focus: "center",
    hero: "/brand/heroes/tasks.jpg",
    editorial: "/brand/campaigns/editorial/referral-flowers.webp",
  },
  {
    match:
      /seasonal|holiday|thanksgiving|christmas|new year|spring|summer|autumn|winter/,
    label: "Seasonal and Holiday Campaigns",
    description: "Send a timely note that captures the warmth of the season.",
    statement: "Make every season an opportunity to connect.",
    focus: "center",
    hero: "/brand/campaigns/editorial/seasonal-fireside.webp",
    editorial: "/brand/campaigns/editorial/seasonal-table.webp",
  },
  {
    match: /seller|listing|home valuation/,
    label: "Seller Journey",
    description:
      "Help sellers prepare their homes and make informed decisions at each step.",
    statement: "Exceptional homes deserve exceptional marketing.",
    focus: "center",
    hero: "/brand/dashboard/listing-alert.webp",
    editorial: "/brand/heroes/properties-listing.png",
  },
  {
    match: /buyer|home search|homeownership/,
    label: "Buyer Journey",
    description:
      "Give buyers the guidance they need from their first search to closing day.",
    statement: "Every great journey begins with possibility.",
    focus: "center",
    hero: "/brand/dashboard/buyer-nurture.webp",
    editorial: "/brand/heroes/dashboard-interior.jpg",
  },
];

const fallback = {
  label: "Custom Campaign",
  description: "A sequence of personal touchpoints tailored to your audience.",
  statement: "Make every touchpoint meaningful.",
  focus: "center",
  hero: "/brand/heroes/campaign-library-interior.png",
  editorial: "/brand/heroes/voice-scripts-hero.png",
};

export function campaignCollection(
  category: string | null | undefined,
  name: string,
) {
  for (const value of [category, name]) {
    const normalized = value?.toLowerCase().replace(/[-_]+/g, " ") ?? "";
    const collection = collections.find((entry) =>
      entry.match.test(normalized),
    );
    if (collection) return collection;
  }
  return fallback;
}
