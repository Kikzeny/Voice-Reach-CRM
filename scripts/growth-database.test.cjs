const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { PGlite } = require(
    process.env.MYARI_PGLITE_MODULE || "@electric-sql/pglite",
  );
(async () => {
  const db = new PGlite();
  let checks = 0;
  const ok = (v) => {
      assert(v);
      checks++;
    },
    q = async (s, p) => (await db.query(s, p)).rows,
    denied = async (s, p) => {
      await assert.rejects(() => q(s, p));
      checks++;
    };
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;create table contacts(id uuid primary key,owner_id text);create table task_transactions(id uuid primary key,owner_id text,contact_id uuid);create table audit_logs(id uuid default gen_random_uuid(),owner_id text,action text,entity_type text,entity_id uuid,metadata jsonb);grant select on contacts,task_transactions to service_role;grant insert on audit_logs to service_role;",
  );
  await db.exec(
    "alter default privileges in schema public grant all on tables to anon,authenticated,service_role;",
  );
  const sql = fs.readFileSync(
    "supabase/migrations/20261205163824_business_growth_tracker.sql",
    "utf8",
  );
  await db.exec("begin;" + sql.replace(/^begin;|^commit;/gm, "") + "rollback;");
  ok(
    (await q("select to_regclass('public.business_growth_records') as t"))[0]
      .t === null,
  );
  await db.exec(sql);
  ok(
    (
      await q(
        "select has_table_privilege('service_role','public.business_growth_versions','UPDATE') as overgrant",
      )
    )[0].overgrant,
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261205222304_growth_ledger_service_grants.sql",
      "utf8",
    ),
  );
  ok(
    !(
      await q(
        "select has_table_privilege('service_role','public.business_growth_records','TRUNCATE') as allowed",
      )
    )[0].allowed,
  );
  ok(
    !(
      await q(
        "select has_table_privilege('service_role','public.business_growth_versions','UPDATE') as allowed",
      )
    )[0].allowed,
  );
  ok(
    !(
      await q(
        "select has_table_privilege('service_role','public.business_growth_receipts','DELETE') as allowed",
      )
    )[0].allowed,
  );
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  await q("insert into contacts values($1,$2),($3,$4)", [
    id(1),
    "a",
    id(2),
    "b",
  ]);
  await q("insert into task_transactions values($1,$2,$3),($4,$5,$6)", [
    id(10),
    "a",
    id(1),
    id(11),
    "b",
    id(2),
  ]);
  await db.exec("set role authenticated;");
  await denied("select * from business_growth_records");
  await denied("select * from business_growth_versions");
  await denied("select * from business_growth_receipts");
  await denied("select save_business_growth_record('a',$1,'goal',0,$2,'{}')", [
    id(20),
    id(100),
  ]);
  await db.exec("reset role;set role service_role;");
  const goal = {
    year: 2026,
    currency: "USD",
    incomeTargetCents: 10000000,
    incomeBasis: "net",
    closingTarget: 10,
  };
  const save = async (owner, record, kind, expected, op, payload) =>
    (
      await q("select save_business_growth_record($1,$2,$3,$4,$5,$6) as r", [
        owner,
        record,
        kind,
        expected,
        op,
        payload,
      ])
    )[0].r;
  const a = await save("a", id(20), "goal", 0, id(100), goal);
  ok(a.version === 1);
  ok(a.owner_id === "a");
  ok((await save("a", id(20), "goal", 0, id(100), goal)).version === 1);
  ok(
    (await q("select count(*)::int as n from business_growth_versions"))[0]
      .n === 1,
  );
  await assert.rejects(
    () =>
      save("a", id(20), "goal", 0, id(100), { ...goal, incomeTargetCents: 1 }),
    /GROWTH_CONFLICT/,
  );
  checks++;
  await save("a", id(20), "goal", 1, id(101), {
    ...goal,
    incomeTargetCents: 20000000,
  });
  ok((await save("a", id(20), "goal", 0, id(100), goal)).version === 1);
  ok(
    (
      await q("select version from business_growth_records where id=$1", [
        id(20),
      ])
    )[0].version === 2,
  );
  await assert.rejects(
    () => save("a", id(20), "goal", 1, id(102), goal),
    /GROWTH_CONFLICT/,
  );
  checks++;
  await assert.rejects(
    () => save("b", id(20), "goal", 2, id(103), goal),
    /GROWTH_NOT_FOUND/,
  );
  checks++;
  await assert.rejects(
    () => save("a", id(21), "goal", 0, id(104), goal),
    /GROWTH_DUPLICATE/,
  );
  checks++;
  const revenue = {
    currency: "USD",
    reference: "Ocean buyer",
    propertyAddress: "123 Example Way",
    contactId: id(1),
    taskTransactionId: id(10),
    transactionType: "buyer",
    status: "potential",
    expectedCloseDate: "2026-03-01",
    actualCloseDate: null,
  };
  await save("a", id(30), "revenue", 0, id(110), revenue);
  await assert.rejects(
    () =>
      save("a", id(31), "revenue", 0, id(111), {
        ...revenue,
        reference: "Different name",
      }),
    /GROWTH_DUPLICATE/,
  );
  checks++;
  await assert.rejects(
    () =>
      save("a", id(32), "revenue", 0, id(112), {
        ...revenue,
        reference: "Foreign contact",
        contactId: id(2),
        taskTransactionId: null,
      }),
    /GROWTH_NOT_FOUND/,
  );
  checks++;
  await assert.rejects(
    () =>
      save("a", id(33), "revenue", 0, id(113), {
        ...revenue,
        reference: "Foreign task",
        taskTransactionId: id(11),
      }),
    /GROWTH_NOT_FOUND/,
  );
  checks++;
  await assert.rejects(
    () =>
      save("a", id(34), "revenue", 0, id(114), {
        ...revenue,
        reference: "Wrong contact",
        contactId: null,
      }),
    /GROWTH_NOT_FOUND/,
  );
  checks++;
  await denied("update business_growth_versions set payload='{}'");
  await denied("delete from business_growth_receipts");
  ok(
    (
      await q(
        "select count(*)::int as n from business_growth_records where owner_id='b'",
      )
    )[0].n === 0,
  );
  ok(
    (
      await q(
        "select count(*)::int as n from business_growth_receipts where operation_id=$1",
        [id(111)],
      )
    )[0].n === 0,
  );
  const v = await q("select version from business_growth_records where id=$1", [
    id(30),
  ]);
  const results = await Promise.allSettled([
    save("a", id(30), "revenue", v[0].version, id(120), {
      ...revenue,
      reference: "Updated one",
    }),
    save("a", id(30), "revenue", v[0].version, id(121), {
      ...revenue,
      reference: "Updated two",
    }),
  ]);
  ok(results.filter((r) => r.status === "fulfilled").length === 1);
  ok(results.filter((r) => r.status === "rejected").length === 1);
  ok(
    (
      await q(
        "select bool_and(relrowsecurity) as secure from pg_class where relname in ('business_growth_records','business_growth_versions','business_growth_receipts')",
      )
    )[0].secure,
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      engine: "Isolated PGlite PostgreSQL",
      scope:
        "Exact migration, rollback, grants/RLS, tenant/contact/task binding, duplicate prevention, CAS, replay and immutable versions. No hosted data.",
    }),
  );
  await db.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
