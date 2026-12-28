const assert = require("node:assert/strict"),
  { fixture } = require("./campaign-audit/harness.cjs");
(async () => {
  const f = fixture(),
    route = f.load("app/api/contacts/pipeline/route"),
    config = f.load("lib/contacts/pipeline/configuration"),
    financial = f.load("lib/contacts/pipeline/financials"),
    { base, closed } = require("./growth/fixtures.cjs");
  let checks = 0;
  const ok = (v) => {
      assert(v);
      checks++;
    },
    db = f.stubs["@/lib/supabaseAdmin"].supabaseAdmin;
  let calls = 0;
  db.rpc = async (name, p) => {
    calls++;
    ok(p.p_owner === f.owner);
    return { data: { ownerId: f.owner, configured: false } };
  };
  delete process.env.PIPELINE_CUSTOMIZATION_ENABLED;
  let r = await route.GET(
    new Request("https://myari.test/api/contacts/pipeline"),
  );
  ok(r.status === 200);
  ok(calls === 0);
  process.env.PIPELINE_CUSTOMIZATION_ENABLED = "true";
  r = await route.GET(new Request("https://myari.test/api/contacts/pipeline"));
  ok(r.status === 200);
  r = await route.GET(
    new Request("https://myari.test/api/contacts/pipeline?ownerId=other"),
  );
  ok(r.status === 400);
  r = await route.POST(
    new Request("https://myari.test/api/contacts/pipeline", {
      method: "POST",
      headers: { origin: "https://evil.test" },
      body: "{}",
    }),
  );
  ok(r.status === 403);
  const body = { action: "initialize", operationId: f.id(10), data: {} };
  r = await route.POST(
    new Request("https://myari.test/api/contacts/pipeline", {
      method: "POST",
      headers: { origin: "https://myari.test" },
      body: JSON.stringify({ ...body, ownerId: "other" }),
    }),
  );
  ok(r.status === 400);
  db.rpc = async () => ({ data: { ownerId: "other" } });
  r = await route.GET(new Request("https://myari.test/api/contacts/pipeline"));
  ok(r.status === 503);
  f.actor("");
  r = await route.GET(new Request("https://myari.test/api/contacts/pipeline"));
  ok(r.status === 401);
  ok(!config.PipelineQuery.safeParse({ groupBy: "assignee" }).success);
  ok(!config.PipelineQuery.safeParse({ pageSize: 30000 }).success);
  ok(
    !config.PipelineMutation.safeParse({
      ...body,
      action: "move",
      data: {
        contactId: f.id(1),
        stageId: f.id(2),
        expectedType: "Cold Lead",
        expectedPositionVersion: -1,
      },
    }).success,
  );
  const rows = [
    {
      id: f.id(11),
      owner_id: f.owner,
      stage_id: f.id(1),
      group_keys: ["v:buyer", "v:buyer"],
      payload: { ...base, contactId: f.id(1) },
    },
    {
      id: f.id(12),
      owner_id: f.owner,
      stage_id: f.id(1),
      group_keys: ["v:buyer"],
      payload: { ...closed, contactId: f.id(1) },
    },
  ];
  const amounts = financial.pipelineFinancials(f.owner, rows);
  ok(amounts.buckets["v:buyer|" + f.id(1)].earned > 0);
  ok(amounts.buckets["v:buyer|" + f.id(1)].potential > 0);
  ok(
    amounts.contacts[f.id(1)].earned ===
      amounts.buckets["v:buyer|" + f.id(1)].earned,
  );
  assert.throws(() => financial.pipelineFinancials("other", rows));
  checks++;
  assert.throws(() =>
    financial.pipelineFinancials(f.owner, [rows[0], rows[0]]),
  );
  checks++;
  // Card context must use verified, owned records and bounded lookups only.
  f.actor(f.owner);
  const contextRoute = f.load("app/api/contacts/pipeline/card-context/route");
  f.tables.contacts = [
    { id: f.id(1), owner_id: f.owner },
    { id: f.id(2), owner_id: "other" },
  ];
  f.tables.contact_tasks = [
    {
      id: f.id(31),
      owner_id: f.owner,
      contact_id: f.id(1),
      title: "Synthetic follow-up",
      due_at: "2027-01-04",
      completed_at: null,
    },
    {
      id: f.id(32),
      owner_id: "other",
      contact_id: f.id(1),
      title: "PRIVATE",
      due_at: "2027-01-01",
      completed_at: null,
    },
  ];
  f.tables.calendar_events = [
    {
      id: f.id(33),
      owner_id: f.owner,
      contact_id: f.id(1),
      title: "Synthetic meeting",
      starts_at: "2099-01-04",
    },
  ];
  f.tables.campaign_recipients = [
    { owner_id: f.owner, contact_id: f.id(1), campaign_id: f.id(34) },
  ];
  f.tables.campaigns = [
    {
      id: f.id(34),
      owner_id: f.owner,
      name: "Synthetic draft",
      status: "draft",
    },
  ];
  r = await contextRoute.GET(
    new Request(
      `https://myari.test/api/contacts/pipeline/card-context?ids=${f.id(1)},${f.id(2)}`,
    ),
  );
  const context = await r.json();
  ok(
    r.status === 200 &&
      context.contexts[f.id(1)].followup.title === "Synthetic follow-up",
  );
  ok(
    !context.contexts[f.id(2)] && !JSON.stringify(context).includes("PRIVATE"),
  );
  ok(context.contexts[f.id(1)].appointment.title === "Synthetic meeting");
  ok(context.contexts[f.id(1)].campaigns[0].status === "draft");
  ok(r.headers.get("cache-control") === "private, no-store");
  r = await contextRoute.GET(
    new Request(
      "https://myari.test/api/contacts/pipeline/card-context?ids=not-an-id",
    ),
  );
  ok(r.status === 400);
  r = await contextRoute.GET(
    new Request(
      `https://myari.test/api/contacts/pipeline/card-context?ids=${Array.from({ length: 51 }, (_, i) => f.id(i + 1)).join(",")}`,
    ),
  );
  ok(r.status === 400);
  f.tables.contact_tasks = Array.from({ length: 1001 }, (_, i) => ({
    id: f.id(i + 100),
    owner_id: f.owner,
    contact_id: f.id(1),
    title: "Bounded synthetic task",
    due_at: "2027-01-04",
    completed_at: null,
  }));
  r = await contextRoute.GET(
    new Request(
      `https://myari.test/api/contacts/pipeline/card-context?ids=${f.id(1)}`,
    ),
  );
  ok((await r.json()).contexts[f.id(1)].followup === undefined);
  delete process.env.PIPELINE_CUSTOMIZATION_ENABLED;
  const before = f.calls.length;
  r = await contextRoute.GET(
    new Request(
      `https://myari.test/api/contacts/pipeline/card-context?ids=${f.id(1)}`,
    ),
  );
  ok(r.status === 404 && f.calls.length === before);
  ok(amounts.overview.estimatedTransactionValueCents === base.salePriceCents);
  ok(
    amounts.values[f.id(1)].potential === base.salePriceCents &&
      amounts.values[f.id(1)].closed === closed.salePriceCents,
  );
  ok(
    amounts.overview.potentialNetCents === amounts.contacts[f.id(1)].potential,
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Disabled paths, authentication, owner injection, origin, bounded reads, unsupported fields, ledger-derived amounts and tenant/duplicate rejection",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
