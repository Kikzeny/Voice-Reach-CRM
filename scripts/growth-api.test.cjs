const assert = require("node:assert/strict"),
  { fixture } = require("./campaign-audit/harness.cjs"),
  { base, closed } = require("./growth/fixtures.cjs");
(async () => {
  const f = fixture();
  f.stubs["server-only"] = {};
  let eligible = true,
    ai = false,
    calls = 0;
  f.stubs["@/lib/billing/settings-store"] = {
    loadSavedSettings: async () => ({
      billing: { subscriptionStatus: eligible ? "trialing" : "canceled" },
    }),
  };
  f.stubs["@/lib/assistant/config"] = { assistantAccess: async () => ai };
  f.tables.business_growth_records = [];
  const db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  let fail = false;
  const receipts = new Map();
  db.rpc = async (name, p) => {
    calls++;
    assert.equal(name, "save_business_growth_record");
    if (fail)
      return {
        data: null,
        error: { message: "private infrastructure detail" },
      };
    const key = p.p_owner + ":" + p.p_operation;
    const signature = JSON.stringify(p);
    if (receipts.has(key)) {
      const old = receipts.get(key);
      return old.signature === signature
        ? { data: old.row, error: null }
        : { error: { message: "GROWTH_CONFLICT" } };
    }
    const old = f.tables.business_growth_records.find((x) => x.id === p.p_id);
    if (old && old.owner_id !== p.p_owner)
      return { error: { message: "GROWTH_NOT_FOUND" } };
    if ((old?.version ?? 0) !== p.p_expected)
      return { error: { message: "GROWTH_CONFLICT" } };
    const row = {
      id: p.p_id,
      owner_id: p.p_owner,
      record_type: p.p_kind,
      payload: p.p_payload,
      version: (old?.version ?? 0) + 1,
      created_at: "2026-01-01",
      updated_at: "2026-01-01",
    };
    if (old) Object.assign(old, row);
    else f.tables.business_growth_records.push(row);
    receipts.set(key, { signature, row: { ...row } });
    return { data: row, error: null };
  };
  const routes = {
    get: f.load("app/api/growth/route").GET,
    save: f.load("app/api/growth/save/route").POST,
    export: f.load("app/api/growth/export/route").GET,
    access: f.load("app/api/growth/access/route").GET,
  };
  let checks = 0;
  const ok = (v) => {
    assert(v);
    checks++;
  };
  const get = (query = "year=2026", headers = {}) =>
    new Request("https://myari.test/api/growth?" + query, { headers });
  const save = (payload, overrides = {}, headers = {}) =>
    new Request("https://myari.test/api/growth/save", {
      method: "POST",
      headers: {
        origin: "https://myari.test",
        "content-type": "application/json",
        ...headers,
      },
      body: JSON.stringify({
        id: f.id(100),
        kind: "revenue",
        expectedVersion: 0,
        operationId: f.id(200),
        payload,
        ...overrides,
      }),
    });
  process.env.GROWTH_TRACKER_ENABLED = "false";
  ok((await routes.get(get())).status === 404);
  ok(calls === 0);
  process.env.GROWTH_TRACKER_ENABLED = "true";
  f.actor(null);
  ok((await routes.get(get())).status === 401);
  f.actor(f.owner);
  ok(
    (await routes.get(get("year=2026", { "X-MyARI-Owner": "other" })))
      .status === 404,
  );
  ok((await routes.get(get("owner=other"))).status === 400);
  f.tables.contacts.push(
    {
      id: f.id(1),
      owner_id: f.owner,
      first_name: "Synthetic",
      phone: "+14075550101",
    },
    {
      id: f.id(2),
      owner_id: "other",
      first_name: "Private other",
      phone: "+14075550102",
    },
  );
  ok(
    (await routes.save(save(base, {}, { origin: "https://evil.test" })))
      .status === 403,
  );
  const scopedExport = await routes.export(get("year=2026&status=potential"));
  ok(scopedExport.status === 200);
  ok(!(await scopedExport.text()).includes("Synthetic 123 Ocean"));
  ok((await routes.get(get("year=2026&ledgerFrom=2026-02-30"))).status === 400);
  eligible = false;
  ok((await routes.save(save(base))).status === 403);
  eligible = true;
  ok((await routes.save(save({ ...base, contactId: f.id(2) }))).status === 404);
  ok(calls === 0);
  fail = true;
  const failed = await routes.save(save(base));
  ok(failed.status === 503);
  ok(!(await failed.text()).includes("private infrastructure detail"));
  fail = false;
  ok((await routes.save(save(closed))).status === 200);
  ok((await routes.save(save(closed))).status === 200);
  ok(f.tables.business_growth_records.length === 1);
  const report = await routes.get(get());
  const data = await report.json();
  ok(data.success && data.ownerId === f.owner);
  ok(data.totals.netEarnedCents === 700000);
  ok(data.canEdit === true && data.aiAvailable === false);
  ok(report.headers.get("cache-control").includes("no-store"));
  ai = true;
  ok((await (await routes.get(get())).json()).aiAvailable === true);
  ok(
    (
      await routes.save(
        save(
          { ...closed, receivedCents: 700000, paymentStatus: "paid" },
          { expectedVersion: 1, operationId: f.id(201) },
        ),
      )
    ).status === 200,
  );
  ok(
    (
      await routes.save(
        save(closed, { expectedVersion: 1, operationId: f.id(202) }),
      )
    ).status === 409,
  );
  const exported = await routes.export(get());
  ok(exported.status === 200);
  const csv = await exported.text();
  ok(csv.includes("Synthetic 123 Ocean"));
  ok(csv.includes("7000.00"));
  ok(exported.headers.get("content-disposition").includes("attachment"));
  eligible = false;
  ok((await routes.export(get())).status === 200);
  ok((await (await routes.get(get())).json()).canEdit === false);
  f.actor("other");
  const b = await (await routes.get(get())).json();
  ok(b.records.length === 0 && b.totals.netEarnedCents === 0);
  ok(
    !(await (await routes.export(get())).text()).includes(
      "Synthetic 123 Ocean",
    ),
  );
  ok(
    (
      await routes.save(
        save(base, {
          id: f.id(100),
          expectedVersion: 2,
          operationId: f.id(210),
        }),
      )
    ).status === 403,
  );
  eligible = true;
  ok(
    (
      await routes.save(
        save(
          { ...base, contactId: null },
          { id: f.id(100), expectedVersion: 2, operationId: f.id(211) },
        ),
      )
    ).status === 404,
  );
  eligible = false;
  f.actor(f.owner);
  process.env.ASSISTANT_V2_OWNER_IDS = f.owner;
  process.env.GROWTH_TRACKER_PILOT_OWNER_IDS = "";
  ok((await (await routes.get(get())).json()).canEdit === false);
  process.env.GROWTH_TRACKER_PILOT_OWNER_IDS = " " + f.owner + ", qa-founder ";
  ok((await (await routes.get(get())).json()).canEdit === true);
  ok(
    (
      await routes.save(
        save(
          { ...base, contactId: null, reference: "Pilot-only goal test" },
          { id: f.id(300), operationId: f.id(301) },
        ),
      )
    ).status === 200,
  );
  f.actor("qa-founder");
  ok((await (await routes.get(get())).json()).canEdit === true);
  f.actor("qa-owner-suffix");
  ok((await (await routes.get(get())).json()).canEdit === false);
  process.env.GROWTH_TRACKER_PILOT_OWNER_IDS = "";
  f.actor(f.owner);
  ok((await (await routes.get(get())).json()).canEdit === false);
  const priorEnv = Object.fromEntries(
    [
      "GROWTH_TRACKER_PREVIEW_EDITING_ENABLED",
      "VERCEL_ENV",
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_URL",
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
      "CLERK_SECRET_KEY",
    ].map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, {
    GROWTH_TRACKER_PREVIEW_EDITING_ENABLED: "true",
    VERCEL_ENV: "preview",
    NEXT_PUBLIC_SUPABASE_URL: "https://jojgdfpmaxvbhobjrsbm.supabase.co",
    SUPABASE_URL: "https://jojgdfpmaxvbhobjrsbm.supabase.co",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_SYNTHETIC_ONLY",
    CLERK_SECRET_KEY: "sk_test_SYNTHETIC_ONLY",
  });
  f.actor("any-authenticated-development-owner");
  ok((await (await routes.get(get())).json()).canEdit === true);
  process.env.VERCEL_ENV = "production";
  ok((await (await routes.get(get())).json()).canEdit === false);
  process.env.VERCEL_ENV = "preview";
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://qlochlyyimulyzzrzyac.supabase.co";
  ok((await (await routes.get(get())).json()).canEdit === false);
  process.env.NEXT_PUBLIC_SUPABASE_URL =
    "https://jojgdfpmaxvbhobjrsbm.supabase.co";
  process.env.CLERK_SECRET_KEY = "sk_live_SYNTHETIC_ONLY";
  ok((await (await routes.get(get())).json()).canEdit === false);
  for (const [key, value] of Object.entries(priorEnv))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  delete process.env.ASSISTANT_V2_OWNER_IDS;
  ok(
    f.tables.campaign_recipients.length === 0 &&
      f.tables.outbound_messages.length === 0,
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Actual authenticated API/service code with synthetic Clerk, persisted billing status and DB boundaries. Trial editing, expired read/export, failures, replay, tenant isolation and no sends.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
