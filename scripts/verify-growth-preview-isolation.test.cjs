const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const script = fs.readFileSync(
  "scripts/verify-growth-preview-isolation.cjs",
  "utf8",
);
const base = {
  VERCEL_ENV: "preview",
  VERCEL_PROJECT_ID: "prj_MqHNtWh9g4kUTZWUG422rUrjmlDr",
  NEXT_PUBLIC_SUPABASE_URL: "https://jojgdfpmaxvbhobjrsbm.supabase.co",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
    "pk_test_" +
    Buffer.from("moved-stag-4.clerk.accounts.dev$").toString("base64"),
  CLERK_SECRET_KEY: "sk_test_SYNTHETIC_ONLY",
  SUPABASE_SERVICE_ROLE_KEY:
    "x." +
    Buffer.from(
      JSON.stringify({ ref: "jojgdfpmaxvbhobjrsbm", role: "service_role" }),
    ).toString("base64url") +
    ".x",
  GROWTH_TRACKER_ENABLED: "true",
};
async function run(patch = {}, bad = "") {
  let exit = 0;
  const logs = [];
  await vm.runInNewContext(script, {
    process: {
      env: { ...base, ...patch },
      exit: (c) => {
        exit = c;
      },
    },
    Buffer,
    AbortSignal,
    fetch: async (url) => ({
      ok: !url.includes(bad || "not-a-real-matching-url"),
      json: async () =>
        url.includes("api.clerk.com")
          ? { id: "user_3LwZAnQJeDHfQvHyMG2dTuCJS4A" }
          : [],
    }),
    console: { log: (m) => logs.push(m), error: (m) => logs.push(m) },
  });
  assert(!logs.some((m) => m.includes("SYNTHETIC_ONLY")));
  return exit;
}
(async () => {
  assert.equal(await run(), 0);
  for (const patch of [
    { VERCEL_ENV: "production" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://qlochlyyimulyzzrzyac.supabase.co" },
    { CLERK_SECRET_KEY: "sk_live_SYNTHETIC_ONLY" },
    { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_SYNTHETIC_ONLY" },
    { ALLOW_LIVE_OUTBOUND: "true" },
    { STRIPE_SECRET_KEY: "SYNTHETIC_ONLY" },
    { GROWTH_TRACKER_ENABLED: "false" },
    { SUPABASE_SERVICE_ROLE_KEY: "bad" },
    { VERCEL_PROJECT_ID: "wrong" },
  ])
    assert.equal(await run(patch), 1);
  assert.equal(await run({}, "api.clerk.com"), 1);
  assert.equal(await run({}, "supabase.co"), 1);
  console.log(
    "PASS 12 synthetic isolated Preview binding guards; no provider calls or credentials used.",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
