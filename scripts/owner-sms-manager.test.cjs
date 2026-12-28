const assert = require("node:assert/strict");
const { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  process.env.VERCEL_ENV = "preview";
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://jojgdfpmaxvbhobjrsbm.supabase.co";
  const f = fixture(),
    db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  f.stubs["server-only"] = {};
  let clock = Date.parse("2026-12-02T01:00:00Z");
  const from = db.from.bind(db);
  db.from = (table) => {
    const q = from(table),
      insert = q.insert;
    q.contains = (k, o) => {
      for (const [a, v] of Object.entries(o)) q.eq(`${k}->>${a}`, String(v));
      return q;
    };
    q.insert = (value) =>
      insert.call(q, { ...value, created_at: new Date(clock++).toISOString() });
    return q;
  };
  const store = f.load("lib/messaging/owner-sms/store"),
    route = f.load("app/api/owner/sms-consent/review/route"),
    program = f.load("lib/messaging/owner-sms/program");
  const owner = store.OWNER_SMS_OWNER_ID;
  let checks = 0;
  const ok = (x) => {
    assert(x);
    checks++;
  };
  const post = (b) =>
    new Request("https://myari.test/api/owner/sms-consent/review", {
      method: "POST",
      headers: {
        origin: "https://myari.test",
        "content-type": "application/json",
      },
      body: JSON.stringify(b),
    });
  const get = (q = "") =>
    new Request("https://myari.test/api/owner/sms-consent/review" + q);
  const submit = async (n, service = true, marketing = true) =>
    store.recordSubmission({
      requestId: f.id(n),
      phone: "+14075551234",
      service,
      marketing,
      version: program.OWNER_SMS.version,
    });
  const review = (
    n,
    decision = "approve",
    scopes = { service: true, marketing: true },
    op = n + 100,
  ) => ({
    receiptId: f.id(n),
    verified: decision === "approve",
    decision,
    scopes,
    method: decision === "approve" ? "written_confirmation" : "not_verified",
    reference: "Synthetic test evidence; no real recipient",
    operationId: f.id(op),
  });
  await submit(1001, true, false);
  f.actor(null);
  ok((await route.GET(get())).status === 401);
  f.actor("unrelated");
  ok((await route.GET(get())).status === 403);
  f.actor("user_3LbCsPoH76YvWJhXwzhHPzltnoR");
  ok((await route.GET(get())).status === 403);
  f.actor(owner);
  let data = (await (await route.GET(get())).json()).data;
  ok(data.submissions.length === 1 && data.submissions[0].status === "pending");
  ok(
    data.submissions[0].selected.service &&
      !data.submissions[0].selected.marketing,
  );
  ok((await route.GET(get("?owner=unrelated"))).status === 400);
  ok((await route.GET(get("?page=10001"))).status === 400);
  ok((await route.POST(post(review(1001, "approve")))).status === 409); // cannot approve unselected marketing
  ok(
    (
      await route.POST(
        post(review(1001, "approve", { service: true, marketing: false })),
      )
    ).status === 200,
  );
  ok(!!(await store.ownerSmsConsentIssue(owner, "+14075551234"))); // service never becomes marketing
  await submit(1002);
  data = (await (await route.GET(get())).json()).data;
  ok(data.submissions.find((x) => x.id === f.id(1001)).status === "superseded");
  const rejection = review(1002, "reject");
  ok((await route.POST(post(rejection))).status === 200);
  const count = f.tables.audit_logs.length;
  // PostgreSQL JSONB may reorder object keys. Identical retries must still confirm the original write.
  const prior = f.tables.audit_logs.find((r) => r.id === rejection.operationId);
  prior.metadata = Object.fromEntries(Object.entries(prior.metadata).reverse());
  ok(
    (await route.POST(post(rejection))).status === 200 &&
      f.tables.audit_logs.length === count,
  );
  ok((await route.POST(post(review(1002, "approve")))).status === 409); // rejected receipt is terminal
  await submit(1003);
  ok((await route.POST(post(review(1003)))).status === 200);
  ok((await store.ownerSmsConsentIssue(owner, "+14075551234")) === null);
  ok(
    (
      await route.POST(
        post(
          review(1001, "revoke", { service: false, marketing: false }, 1200),
        ),
      )
    ).status === 200,
  ); // withdrawal applies across receipts for phone
  ok(!!(await store.ownerSmsConsentIssue(owner, "+14075551234")));
  ok(
    (
      await route.POST(
        post(review(1003, "approve", { service: true, marketing: true }, 1201)),
      )
    ).status === 409,
  );
  data = (await (await route.GET(get())).json()).data;
  ok(data.submissions.find((x) => x.id === f.id(1003)).status === "revoked");
  const history = (
    await (await route.GET(get("?receiptId=" + f.id(1001)))).json()
  ).data.history;
  ok(history.length === 2 && history[0].decision === "revoke");
  f.tables.audit_logs.push({
    id: f.id(1500),
    owner_id: "other",
    action: store.SUBMITTED,
    metadata: { phone: "private-other" },
    created_at: new Date(clock++).toISOString(),
  });
  ok((await route.GET(get("?receiptId=" + f.id(1500)))).status === 404);
  data = (await (await route.GET(get())).json()).data;
  ok(!JSON.stringify(data).includes("private-other"));
  f.fail("audit_logs");
  ok((await route.GET(get())).status === 503);
  ok((await route.POST(post(review(1003, "revoke")))).status === 503);
  f.fail(null);
  ok(
    f.tables.audit_logs.every(
      (r) =>
        r.action !== store.REVIEWED || r.metadata.sendingAuthorized === false,
    ),
  );
  ok(
    !f.tables.contacts.length &&
      !f.tables.campaigns.length &&
      !f.payloads.length,
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Actual private API/service; synthetic Clerk and DB. Includes partial scopes, withdrawal across receipts, history, isolation and fail-closed stale approval.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
