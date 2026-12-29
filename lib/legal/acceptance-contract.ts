import { ACKNOWLEDGMENT_TEXT, CUSTOMER_DISCLOSURE_V1 } from "./customer-disclosure-v1";
export const ACCEPTANCE_STAGES = ["trial", "paid", "trial_and_paid"] as const;
export type AcceptanceStage = (typeof ACCEPTANCE_STAGES)[number];
export const ACCEPTANCE_STAGE_COPY: Record<AcceptanceStage, string> = {
  trial: "Before starting your free trial",
  paid: "Before proceeding to paid subscription or payment setup",
  trial_and_paid: "Before starting this trial and paid-subscription checkout",
};
export function isAcceptanceStage(value: unknown): value is AcceptanceStage {
  return typeof value === "string" && (ACCEPTANCE_STAGES as readonly string[]).includes(value);
}
export const CUSTOMER_POLICY_BUNDLE = {
  version: "2026-12-29-v1",
  disclosure: CUSTOMER_DISCLOSURE_V1,
  acknowledgment: ACKNOWLEDGMENT_TEXT,
  stageCopy: ACCEPTANCE_STAGE_COPY,
  // Exact policy source digests pin the accepted version independently of future changes.
  // Any revision to these policy texts or their legal dependencies requires
  // a new bundle version, archived copy, source verification, and digest.
  policies: [
    { path: "/terms", revision: "December 29, 2026", source: "components/legal/terms-of-service-content.tsx" },
    { path: "/privacy", revision: "October 2, 2026", source: "components/legal/privacy-policy-content.tsx", blob: "90b7f278fdaf132b238fe8a556d050e5d8fd94fc" },
    { path: "/dpa", revision: "October 2, 2026", source: "components/legal/dpa-content.tsx" },
  ],
  priorPolicySourceCommit: "162b8d839eae3940af63899628e8868acad9e1bf",
  sourceSha256: {
  "components/legal/terms-of-service-content.tsx": "0b34b5323a8198609a69050b08a60fd3972a9eb3d317a0bb53de3daf9ff79ba4",
  "app/terms/page.tsx": "6df60a5701ee6d014e597ed95a86cba581cd056a1f15891a6504fd9147132996",
  "components/legal/privacy-policy-content.tsx": "a01c350d8c0399b915e38a5cbd1f9fbf8f60cab6509f48e4982c15b61bf97581",
  "components/legal/dpa-content.tsx": "940b20bcb4b5da9e312a29bfd1d2847b4555d191c672807bf4c1f6ba75f3a658",
  "lib/legal/company.ts": "662221e5b7008860330f64f87fe094b59974f7cb35156a96353dcb7c7180002e",
  "lib/legal/policy-meta.ts": "f7f78bc0e6da94d7da27fa8667aa7707d311a407891d6c563a6f13eaf9d82994",
  "lib/marketing/site-offer.ts": "f156a60278f2d839ed706bd5cdb0993e08fd157a87833beaa3505a3489ab0dd0",
  "lib/marketing/founding.ts": "1f939651fa711ff6fb7e4ad4194dd3363f6b828acf057c6c64082b2b93dd6584",
  "components/legal/legal-disclaimer.tsx": "fe3b220704de02b25a46aafe714d8c2cac0561fca6a7f1989a95b38328534899",
  "components/legal/legal-contact.tsx": "0108248cee8575ba2d68c76969d65fa03c2e1435668f08c1521bc01101c0a3a2"
},
} as const;
export type AcceptanceChallenge = { stage: AcceptanceStage; bundleHash: string; ownerBinding: string };
export function parseAcceptanceChallenge(value: unknown): AcceptanceChallenge | null {
  if (!value || typeof value !== "object") return null;
  const x = value as Record<string, unknown>;
  if (!isAcceptanceStage(x.stage) || typeof x.bundleHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(x.bundleHash) || typeof x.ownerBinding !== "string" ||
    !/^[a-f0-9]{64}$/.test(x.ownerBinding)) return null;
  return { stage: x.stage, bundleHash: x.bundleHash, ownerBinding: x.ownerBinding };
}
