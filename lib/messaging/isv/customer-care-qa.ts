import "server-only";

// Explicitly approved Development test tenant. Never an alias for the Production owner.
export const CUSTOMER_CARE_QA_OWNER = "user_3DtieiME67vmIjG2ydql23Q1PiK";
export const CUSTOMER_CARE_QA_ACCOUNT = `AC${"c".repeat(32)}`;

export function customerCareQaAllowed() {
  return process.env.CUSTOMER_CARE_QA_ENABLED === "true" &&
    process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_PROJECT_ID === "prj_MqHNtWh9g4kUTZWUG422rUrjmlDr" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://jojgdfpmaxvbhobjrsbm.supabase.co" &&
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_") === true &&
    process.env.CLERK_SECRET_KEY?.startsWith("sk_test_") === true &&
    process.env.CUSTOMER_CARE_QA_OWNER_ID === CUSTOMER_CARE_QA_OWNER &&
    process.env.CUSTOMER_CARE_833_ACCOUNT_SID === CUSTOMER_CARE_QA_ACCOUNT &&
    process.env.ALLOW_LIVE_OUTBOUND === "false" &&
    process.env.CUSTOMER_CARE_833_SEND_ENABLED === "false" &&
    !!process.env.VERCEL_URL &&
    /^myari-clerk-auth-isolated-[a-z0-9]+-magnificent-soless-projects\.vercel\.app$/.test(process.env.VERCEL_URL) &&
    (!process.env.APP_BASE_URL || process.env.APP_BASE_URL === `https://${process.env.VERCEL_URL}`);
}
