(async () => {
  const e = process.env,
    staging = "jojgdfpmaxvbhobjrsbm",
    url = "https://" + staging + ".supabase.co";
  const fail = (m) => {
    throw Error("Growth QA isolation: " + m);
  };
  if (e.VERCEL_ENV !== "preview") fail("Preview target required");
  if (e.VERCEL_PROJECT_ID !== "prj_MqHNtWh9g4kUTZWUG422rUrjmlDr")
    fail("Isolated QA project required");
  if (
    e.NEXT_PUBLIC_SUPABASE_URL !== url ||
    (e.SUPABASE_URL && e.SUPABASE_URL !== url)
  )
    fail("Staging database binding required");
  if (
    !e.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_") ||
    !e.CLERK_SECRET_KEY?.startsWith("sk_test_")
  )
    fail("Development Clerk bindings required");
  const clerkHost = Buffer.from(
    e.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.slice(8),
    "base64",
  )
    .toString()
    .replace(/\$$/, "");
  if (clerkHost !== "moved-stag-4.clerk.accounts.dev")
    fail("Previously verified Development Clerk instance required");
  for (const [k, v] of Object.entries(e)) {
    if (!v) continue;
    if (
      /SUPABASE|DATABASE_URL|POSTGRES.*URL/.test(k) &&
      v.includes("qlochlyyimulyzzrzyac")
    )
      fail("Production database binding detected");
    if (/DATABASE_URL|POSTGRES.*URL/.test(k))
      fail("Unexpected alternate database binding");
    if (
      /^(TWILIO_|STRIPE_|DOTLOOP_|GOOGLE_CLIENT_|RESEND_|SLYBROADCAST_|OPENAI_API_KEY|ANTHROPIC_API_KEY|CRON_SECRET)/.test(
        k,
      )
    )
      fail("External provider binding must be absent");
    if (
      /BILLING|OUTBOUND|RETENTION|PUBLIC.*AI|AI.*PUBLIC|APPROVED_SENDS/.test(
        k,
      ) &&
      v === "true"
    )
      fail("External execution gates must remain off");
  }
  const key = e.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) fail("Staging service binding missing");
  if (key.split(".").length === 3) {
    let claim;
    try {
      claim = JSON.parse(
        Buffer.from(key.split(".")[1], "base64url").toString(),
      );
    } catch {
      fail("Malformed service binding");
    }
    if (claim.ref !== staging || claim.role !== "service_role")
      fail("Staging service-role project mismatch");
  } else if (!key.startsWith("sb_secret_"))
    fail("Unrecognized service binding");
  if (e.GROWTH_TRACKER_ENABLED !== "true") fail("Staging Growth flag required");
  const db = await fetch(url + "/rest/v1/contacts?select=id&limit=0", {
    headers: { apikey: key, Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(15000),
  });
  if (!db.ok) fail("Staging authorization could not be verified");
  const rows = await db.json();
  if (!Array.isArray(rows) || rows.length)
    fail("Expected zero-row staging check");
  const clerk = await fetch(
    "https://api.clerk.com/v1/users/user_3LwZAnQJeDHfQvHyMG2dTuCJS4A",
    {
      headers: { Authorization: "Bearer " + e.CLERK_SECRET_KEY },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!clerk.ok) fail("Verified synthetic Development identity unavailable");
  const user = await clerk.json();
  if (user.id !== "user_3LwZAnQJeDHfQvHyMG2dTuCJS4A")
    fail("Synthetic identity mismatch");
  console.log(
    "PASS Growth QA: Development Clerk verified; staging Supabase authorized; Production and external provider bindings excluded; outbound and billing gates off.",
  );
})().catch((error) => {
  console.error(
    String(error?.message ?? "").startsWith("Growth QA isolation:")
      ? error.message
      : "BLOCKED: Growth QA remote verification failed; no credential values logged.",
  );
  process.exit(1);
});
