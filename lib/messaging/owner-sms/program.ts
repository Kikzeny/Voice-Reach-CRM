/** Public sender facts; no DBA or brokerage legal relationship is asserted. */
export const OWNER_SMS = {
  slug: "kikrealty",
  legalName: "KIKZENY CARTAGENA LLC",
  agent: "Kikzeny Cartagena",
  website: "https://www.kikrealty.com",
  phone: "+12153596910",
  phoneDisplay: "(215) 359-6910",
  email: "Kikzenyc@gmail.com",
  location: "Lake Mary, Florida",
  path: "/sms-consent/kikrealty",
  version: "2026-12-02.1",
} as const;
export const OWNER_SMS_DISCLOSURES = {
  service: `I agree to receive recurring SMS from ${OWNER_SMS.legalName} about appointments, showing arrangements, and follow-ups to my real estate inquiries. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help. Consent is not a condition of purchase.`,
  marketing: `I separately agree to receive recurring marketing SMS from ${OWNER_SMS.legalName}, including property listings, home-search alerts, and real estate offers. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help. Marketing consent is not a condition of purchase.`,
} as const;
