/* Actual route/service code; isolated synthetic database and identities only. */
const assert = require("node:assert/strict");
const { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  process.env.VERCEL_ENV = "preview";
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://jojgdfpmaxvbhobjrsbm.supabase.co";
  const f = fixture(),
    db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  const original = db.from.bind(db);
  db.from = (table) => {
    const q = original(table);
    q.contains = (column, object) => {
      for (const [key, value] of Object.entries(object))
        q.eq(`${column}->>${key}`, String(value));
      return q;
    };
    return q;
  };
  f.stubs["server-only"] = {};
  const store = f.load("lib/messaging/owner-sms/store");
  const program = f.load("lib/messaging/owner-sms/program");
  const owner = store.OWNER_SMS_OWNER_ID;
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  const body = {
    requestId: f.id(901),
    phone: "(407) 555-0101",
    service: true,
    marketing: false,
    version: program.OWNER_SMS.version,
  };
  const route = f.load("app/api/public/sms-consent/kikrealty/route");
  const request = (payload, origin = "https://myari.test") =>
    new Request("https://myari.test/api/public/sms-consent/kikrealty", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  ok((await route.POST(request(body, "https://evil.invalid"))).status === 403);
  ok((await route.POST(request({ ...body, ownerId: "other" }))).status === 400);
  ok((await route.POST(request({ ...body, phone: "bad" }))).status === 400);
  ok((await route.POST(request({ ...body, version: "old" }))).status === 400);
  ok((await route.POST(request({ ...body, website: "bot" }))).status === 400);
  ok(
    (
      await route.POST(
        new Request("https://myari.test/api/public/sms-consent/kikrealty", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        }),
      )
    ).status === 403,
  );
  ok(
    (
      await route.POST(
        new Request("https://myari.test/api/public/sms-consent/kikrealty", {
          method: "POST",
          headers: {
            origin: "https://myari.test",
            "content-type": "text/plain",
          },
          body: "{}",
        }),
      )
    ).status === 415,
  );
  ok((await route.POST(request({ large: "x".repeat(2100) }))).status === 413);
  const response = await route.POST(request(body));
  ok(response.status === 200);
  const saved = await response.json();
  ok(
    saved.data.saved === true &&
      !saved.data.sendingAuthorized &&
      !saved.data.phoneControlVerified,
  );
  const rows = f.tables.audit_logs;
  ok(
    rows.length === 1 &&
      rows[0].owner_id === owner &&
      rows[0].metadata.service === true &&
      rows[0].metadata.marketing === false,
  );
  ok(
    rows[0].metadata.disclosures.marketing.includes(
      "not a condition of purchase",
    ),
  );
  ok((await route.POST(request(body))).status === 200 && rows.length === 1);
  ok((await route.POST(request({ ...body, marketing: true }))).status === 409);
  ok((await store.ownerSmsConsentIssue("other", body.phone)) === null);
  ok(!!(await store.ownerSmsConsentIssue(owner, body.phone)));
  const second = { ...body, requestId: f.id(902), marketing: true };
  ok((await route.POST(request(second))).status === 200);
  rows.find((x) => x.id === second.requestId).created_at =
    "2026-12-02T01:00:00Z";
  ok(!!(await store.ownerSmsConsentIssue(owner, body.phone))); // public opt-in never self-verifies
  const review = f.load("app/api/owner/sms-consent/review/route");
  const reviewBody = {
    receiptId: second.requestId,
    verified: true,
    method: "recorded_call",
    reference: "Synthetic call evidence only",
  };
  f.actor(null);
  ok((await review.POST(request(reviewBody))).status === 401);
  f.actor("unrelated");
  ok((await review.POST(request(reviewBody))).status === 403);
  f.actor(owner);
  ok(
    (await review.POST(request({ ...reviewBody, ownerId: "other" }))).status ===
      400,
  );
  ok(
    (await review.POST(request(reviewBody, "https://evil.invalid"))).status ===
      403,
  );
  ok((await review.POST(request(reviewBody))).status === 200);
  ok((await store.ownerSmsConsentIssue(owner, body.phone)) === null);
  ok(!!(await store.ownerSmsConsentIssue(owner, "+14075550102")));
  const withdrawn = {
    ...body,
    requestId: f.id(903),
    service: false,
    marketing: false,
  };
  ok((await route.POST(request(withdrawn))).status === 200);
  rows.find((x) => x.id === withdrawn.requestId).created_at =
    "2026-12-02T02:00:00Z";
  ok(!!(await store.ownerSmsConsentIssue(owner, body.phone))); // old review never overrides latest decline
  f.fail("audit_logs");
  ok(
    (await route.POST(request({ ...body, requestId: f.id(904) }))).status ===
      503,
  );
  f.fail(null);
  ok(
    !f.tables.contacts.length &&
      !f.tables.campaigns.length &&
      !f.tables.campaign_recipients.length &&
      !f.payloads.length,
  );
  const blocked = await store.ownerSmsConsentIssue(owner, body.phone);
  ok(!!blocked);
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://qlochlyyimulyzzrzyac.supabase.co";
  ok(
    (await route.POST(request({ ...body, requestId: f.id(910) }))).status ===
      503,
  );
  ok(!!(await store.ownerSmsConsentIssue(owner, body.phone)));
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://jojgdfpmaxvbhobjrsbm.supabase.co";
  const fs = require("node:fs");
  ok(
    fs
      .readFileSync("lib/providers/send-authorization.ts", "utf8")
      .includes("await ownerSmsConsentIssue(request.ownerId, request.to)"),
  );
  ok(!fs.readFileSync("lib/legal/company.ts", "utf8").includes("d/b/a"));
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Actual service/API code with synthetic auth and database only; no provider calls, live consent or Production writes.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
