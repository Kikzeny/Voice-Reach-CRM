const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { PGlite } = require("@electric-sql/pglite");
(async () => {
  const db = new PGlite();
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;create table contacts(id uuid primary key,owner_id text,type text,first_name text,last_name text,email text,phone text,source text,category text,tags jsonb,lead_type text,created_at timestamptz default now());create table consent_records(id uuid default gen_random_uuid(),owner_id text,contact_id uuid,status text,created_at timestamptz default now());grant select on consent_records to service_role;grant select,update on contacts to service_role;create table audit_logs(id uuid default gen_random_uuid(),owner_id text,action text,entity_type text,entity_id uuid,metadata jsonb);grant insert on audit_logs to service_role;alter default privileges in schema public grant all on tables to anon,authenticated,service_role;",
  );
  const sql = fs.readFileSync(
    "supabase/migrations/20261205233246_customizable_contact_pipeline.sql",
    "utf8",
  );
  await db.exec(sql);
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261205235627_pipeline_group_identity.sql",
      "utf8",
    ),
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261207004332_pipeline_view_summary.sql",
      "utf8",
    ),
  );
  let checks = 0;
  const ok = (v) => {
      assert(v);
      checks++;
    },
    id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    q = async (s, p) => (await db.query(s, p)).rows;
  await q(
    "insert into contacts(id,owner_id,type,first_name) values($1,$2,$3,$4),($5,$6,$7,$8)",
    [
      id(1),
      "a",
      "Residential Lead",
      "Synthetic A",
      id(2),
      "b",
      "Commercial Lead",
      "Synthetic B",
    ],
  );
  await db.exec("set role service_role");
  const call = async (owner, op, action, data) =>
    (
      await q("select manage_contact_pipeline($1,$2,$3,$4) as r", [
        owner,
        id(op),
        action,
        data,
      ])
    )[0].r;
  const initial = await call("a", 10, "initialize", {});
  ok(initial.stages.length === 3);
  ok((await call("a", 10, "initialize", {})).stages.length === 3);
  await assert.rejects(() => call("a", 10, "save", {}), /PIPELINE_CONFLICT/);
  checks++;
  const added = await call("a", 11, "save", {
    id: id(20),
    expectedVersion: 0,
    name: "Offer prepared",
    color: "#29465B",
    systemStage: "active-lead",
  });
  ok(added.stages.length === 4);
  const moved = await call("a", 12, "move", {
    contactId: id(1),
    stageId: id(20),
    expectedType: "Residential Lead",
    expectedPositionVersion: 0,
  });
  ok(moved.contact.type === "Active Residential Lead");
  ok(moved.contact.pipelineVersion === 1);
  ok(
    (
      await call("a", 12, "move", {
        contactId: id(1),
        stageId: id(20),
        expectedType: "Residential Lead",
        expectedPositionVersion: 0,
      })
    ).contact.pipelineVersion === 1,
  );
  await call("b", 18, "initialize", {});
  await assert.rejects(
    () =>
      call("b", 13, "move", {
        contactId: id(2),
        stageId: id(20),
        expectedType: "Commercial Lead",
        expectedPositionVersion: 0,
      }),
    /PIPELINE_NOT_FOUND/,
  );
  checks++;
  await assert.rejects(
    () =>
      call("a", 14, "move", {
        contactId: id(1),
        stageId: id(20),
        expectedType: "Residential Lead",
        expectedPositionVersion: 0,
      }),
    /PIPELINE_CONFLICT/,
  );
  checks++;
  await assert.rejects(
    () =>
      call("a", 15, "save", {
        id: id(20),
        expectedVersion: 1,
        name: "Bad mapping",
        color: "#29465B",
        systemStage: "past-client",
      }),
    /PIPELINE_MAPPING_IMMUTABLE/,
  );
  checks++;
  await call("a", 16, "archive", { id: id(20), expectedVersion: 1 });
  ok(
    (await q("select type from contacts where id=$1", [id(1)]))[0].type ===
      "Active Residential Lead",
  );
  ok((await q("select count(*)::int as n from contacts"))[0].n === 2);
  await assert.rejects(
    () =>
      call("a", 17, "archive", {
        id: initial.stages[0].id,
        expectedVersion: 1,
      }),
    /PIPELINE_SYSTEM_STAGE_REQUIRED/,
  );
  checks++;
  const read = async (owner, query = {}) =>
    (await q("select read_contact_pipeline($1,$2) as r", [owner, query]))[0].r;
  const summary = await read("a");
  ok(summary.total === 1);
  ok(summary.activeTotal === 1);
  ok(summary.groups.length === 1);
  ok(summary.buckets[0].count === 1);
  const cards = await read("a", {
    stageId: summary.buckets[0].stageId,
    groupKey: summary.groups[0].key,
  });
  ok(cards.contacts.length === 1);
  ok(cards.contacts[0].id === id(1));
  ok((await read("a", { filters: { q: "Synthetic B" } })).total === 0);
  await assert.rejects(
    () => read("b", { stageId: summary.buckets[0].stageId }),
    /PIPELINE_NOT_FOUND/,
  );
  checks++;
  const finance = (
    await q("select read_contact_pipeline_financials($1,$2) as r", [
      "a",
      { groupKeys: [summary.groups[0].key] },
    ])
  )[0].r;
  ok(finance.available === false);
  await db.exec("reset role");
  await q("update contacts set tags=$1 where id=$2", [
    ["VIP", " vip ", "Buyer"],
    id(1),
  ]);
  await db.exec("set role service_role");
  const grouped = await read("a", { groupBy: "tags" });
  ok(grouped.groups.length === 2);
  ok(grouped.total === 1);
  const vip = grouped.groups.find((g) => g.key === "v:vip");
  const tagCards = await read("a", {
    groupBy: "tags",
    stageId: grouped.buckets.find((b) => b.groupKey === vip.key).stageId,
    groupKey: vip.key,
  });
  ok(tagCards.contacts.length === 1);
  // 30k isolated fixtures exercise bounded database cards, not browser/hosted latency.
  await db.exec("reset role");
  await db.exec(
    "insert into contacts(id,owner_id,type,first_name) select gen_random_uuid(),'large','Cold Lead','Synthetic '||lpad(n::text,5,'0') from generate_series(1,30000)n",
  );
  await db.exec("set role service_role");
  await call("large", 30, "initialize", {});
  const start = performance.now();
  const large = await read("large");
  const elapsed = performance.now() - start;
  ok(large.total === 30000);
  const first = await read("large", {
    stageId: large.stages[0].id,
    groupKey: large.groups[0].key,
    pageSize: 25,
  });
  ok(first.contacts.length === 25);
  ok(first.bucketTotal === 30000);
  const second = await read("large", {
    stageId: large.stages[0].id,
    groupKey: large.groups[0].key,
    page: 2,
  });
  ok(!first.contacts.some((c) => second.contacts.some((d) => d.id === c.id)));
  console.log(
    JSON.stringify({
      isolatedDatabaseSummaryMs: Math.round(elapsed),
      contacts: 30000,
      pageSize: first.contacts.length,
    }),
  );
  await assert.rejects(() => q("delete from contact_pipeline_receipts"));
  checks++;
  await assert.rejects(() => q("truncate contact_pipeline_stages cascade"));
  checks++;
  await db.exec("reset role;set role authenticated");
  await assert.rejects(() => q("select * from contact_pipeline_stages"));
  checks++;
  await assert.rejects(() =>
    q("select manage_contact_pipeline($1,$2,$3,$4)", [
      "a",
      id(21),
      "initialize",
      {},
    ]),
  );
  checks++;
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Exact isolated Pipeline migration with Supabase defaults, owned stages, immutable system mapping, atomic moves, CAS/replay, archive preserving contacts, client denials and no campaign/financial writes.",
    }),
  );
  await db.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
