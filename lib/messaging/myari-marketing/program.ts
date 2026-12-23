import { LEGAL_ENTITY, LEGAL_CONTACT_EMAIL } from "@/lib/legal/company";
export const MYARI_SMS = {
  slug: "myari",
  legalName: LEGAL_ENTITY,
  brand: "MyARI",
  path: "/sms-consent/myari",
  website: "https://www.myari.io",
  email: LEGAL_CONTACT_EMAIL,
  version: "2026-12-22.1",
} as const;
export const MYARI_SMS_DISCLOSURE = "I agree to receive recurring promotional SMS from MyARI, operated by Kikzeny Cartagena LLC, about its CRM and AI software, product updates, demonstrations, educational resources and subscription offers. Message frequency varies (up to 4 promotional messages per month). Message and data rates may apply. Reply STOP to opt out or HELP for help. Consent is optional and is not required to purchase.";
