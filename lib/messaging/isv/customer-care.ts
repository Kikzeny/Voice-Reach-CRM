import "server-only";
import { customerCareQaAllowed, CUSTOMER_CARE_QA_OWNER } from "./customer-care-qa";
import { OWNER_SMS_OWNER_ID } from "@/lib/messaging/owner-sms/store";

export const customerCareSender = {
  get ownerId(){return customerCareQaAllowed() ? CUSTOMER_CARE_QA_OWNER : OWNER_SMS_OWNER_ID;},
  number: "+18339977884",
  get accountSid(){return process.env.CUSTOMER_CARE_833_ACCOUNT_SID?.trim();},
  phoneSid: "PN38f7779bb9d566b26a53380074699028",
  verificationSid: "HH778d7e5e2b869c6212035c6ac543808c",
  legalName: "Kikzeny Cartagena LLC",
} as const;

export function customerCareStorageAllowed() {
  if (process.env.CUSTOMER_CARE_QA_ENABLED === "true") return customerCareQaAllowed();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  return process.env.VERCEL_ENV === "production"
    ? url === "https://qlochlyyimulyzzrzyac.supabase.co"
    : url === "https://jojgdfpmaxvbhobjrsbm.supabase.co";
}

export function customerCareBaseUrl() {
  return customerCareQaAllowed() ? `https://${process.env.VERCEL_URL}` : process.env.APP_BASE_URL?.replace(/\/$/, "");
}

export function inboundCustomerCareAccount(): string | null {
  const account = process.env.CUSTOMER_CARE_833_ACCOUNT_SID?.trim();
  if (!customerCareStorageAllowed() || process.env.CUSTOMER_CARE_833_WEBHOOKS_ENABLED !== "true" ||
      !account || !/^AC[0-9a-f]{32}$/i.test(account) ||
      !customerCareBaseUrl()?.startsWith("https://") || (process.env.VERCEL_ENV === "production" && process.env.APP_BASE_URL?.replace(/\/$/,"")!=="https://www.myari.io")) return null;
  return account;
}
