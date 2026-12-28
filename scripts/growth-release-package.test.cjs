const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { PGlite } = require("@electric-sql/pglite");
(async () => {
  const db = new PGlite();
  const setup =
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;create table contacts(id uuid primary key,owner_id text);grant select on contacts to service_role;create table audit_logs(id uuid default gen_random_uuid(),owner_id text,action text,entity_type text,entity_id uuid,metadata jsonb);grant insert on audit_logs to service_role;insert into contacts values('00000000-0000-4000-8000-000000000001','existing-synthetic');insert into audit_logs(owner_id,action) values('existing-synthetic','KEEP');alter default privileges in schema public grant all on tables to anon,authenticated,service_role;";
  await db.exec(setup);
  const sql = fs.readFileSync(
    "docs/growth-tracker/release/PRODUCTION.sql",
    "utf8",
  );
  let checks = 0;
  const ok = (v) => {
      assert(v);
      checks++;
    },
    q = async (sql) => (await db.query(sql)).rows;
  await db.exec("begin;" + sql.replace(/^begin;|^commit;/gm, "") + "rollback;");
  ok(
    (await q("select to_regclass('public.business_growth_records') as t"))[0]
      .t === null,
  );
  ok((await q("select count(*)::int as n from contacts"))[0].n === 1);
  await db.exec(sql);
  ok((await q("select count(*)::int as n from contacts"))[0].n === 1);
  ok(
    (
      await q("select count(*)::int as n from audit_logs where action='KEEP'")
    )[0].n === 1,
  );
  for (const [table, priv] of [
    ["business_growth_records", "DELETE"],
    ["business_growth_records", "TRUNCATE"],
    ["business_growth_versions", "UPDATE"],
    ["business_growth_versions", "DELETE"],
    ["business_growth_receipts", "UPDATE"],
    ["business_growth_receipts", "DELETE"],
  ])
    ok(
      !(
        await q(
          `select has_table_privilege('service_role','public.${table}','${priv}') as allowed`,
        )
      )[0].allowed,
    );
  await db.exec("set role service_role;");
  await db.query(
    "select save_business_growth_record('synthetic','00000000-0000-4000-8000-000000000002','goal',0,'00000000-0000-4000-8000-000000000003',$1::jsonb)",
    [
      JSON.stringify({
        year: 2026,
        currency: "USD",
        incomeTargetCents: 1000000,
        incomeBasis: "net",
        closingTarget: 2,
      }),
    ],
  );
  ok(
    (
      await q(
        "select count(*)::int as n from business_growth_versions where owner_id='synthetic'",
      )
    )[0].n === 1,
  );
  await assert.rejects(() => q("delete from business_growth_versions"));
  checks++;
  await db.exec("reset role");
  await assert.rejects(() => db.exec(sql), /STOP: Growth schema changed/);
  checks++;
  await db.exec("rollback");
  ok(
    (
      await q(
        "select count(*)::int as n from business_growth_records where owner_id='synthetic'",
      )
    )[0].n === 1,
  );
  await db.close();
  console.log(
    JSON.stringify({
      result: "PASS",
      checks,
      scope:
        "Exact atomic Production package on isolated PostgreSQL with Supabase default grants: rollback, repeat guard, append-only service access, original records preserved and save after permission repair.",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
