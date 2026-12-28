/* Dedicated disposable loopback database only. Never accepts a hosted/Postgres URL. */
const { spawn } = require("node:child_process"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
if (
  process.env.MYARI_GROWTH_PG_TEST !== "1" ||
  process.env.PGHOST !== "127.0.0.1" ||
  process.env.PGDATABASE !== "myari_growth_test"
)
  throw Error("Explicit disposable loopback growth database required.");
function sql(s) {
  return new Promise((resolve, reject) => {
    const p = spawn(
      "psql",
      [
        "-X",
        "-q",
        "-t",
        "-A",
        "-v",
        "ON_ERROR_STOP=1",
        "-h",
        "127.0.0.1",
        "-p",
        process.env.PGPORT || "5432",
        "-U",
        "postgres",
        "-d",
        "myari_growth_test",
      ],
      { env: process.env },
    );
    let out = "",
      err = "";
    p.stdout.on("data", (x) => (out += x));
    p.stderr.on("data", (x) => (err += x));
    p.on("error", reject);
    p.on("exit", (c) => (c === 0 ? resolve(out.trim()) : reject(Error(err))));
    p.stdin.end(s);
  });
}
(async () => {
  await sql(
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;create table contacts(id uuid primary key,owner_id text);grant select on contacts to service_role;create table audit_logs(id uuid default gen_random_uuid(),owner_id text,action text,entity_type text,entity_id uuid,metadata jsonb);grant insert on audit_logs to service_role;",
  );
  await sql(
    "alter default privileges in schema public grant all on tables to anon,authenticated,service_role;",
  );
  await sql(
    fs.readFileSync(
      "supabase/migrations/20261205163824_business_growth_tracker.sql",
      "utf8",
    ),
  );
  await sql(
    fs.readFileSync(
      "supabase/migrations/20261205222304_growth_ledger_service_grants.sql",
      "utf8",
    ),
  );
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    goal = {
      year: 2026,
      currency: "USD",
      incomeTargetCents: 10000000,
      incomeBasis: "net",
      closingTarget: 10,
    };
  const call = (record, kind, expected, op, payload) =>
    `set role service_role;select save_business_growth_record('synthetic', '${id(record)}','${kind}',${expected},'${id(op)}','${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb)->>'version';`;
  const first = await Promise.allSettled([
    sql(call(1, "goal", 0, 100, goal)),
    sql(call(1, "goal", 0, 101, goal)),
  ]);
  assert.equal(first.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    first.filter(
      (x) =>
        x.status === "rejected" && /GROWTH_CONFLICT/.test(x.reason.message),
    ).length,
    1,
  );
  const replay = await Promise.all([
    sql(call(1, "goal", 1, 102, { ...goal, closingTarget: 20 })),
    sql(call(1, "goal", 1, 102, { ...goal, closingTarget: 20 })),
  ]);
  assert.deepEqual(replay, ["2", "2"]);
  assert.equal(await sql("select count(*) from business_growth_versions"), "2");
  const revenue = {
    currency: "USD",
    reference: "First",
    contactId: null,
    taskTransactionId: null,
    propertyAddress: "123 Fictional Example Street",
    transactionType: "buyer",
    status: "potential",
    expectedCloseDate: "2026-01-01",
  };
  const duplicate = await Promise.allSettled([
    sql(call(2, "revenue", 0, 103, revenue)),
    sql(
      call(3, "revenue", 0, 104, {
        ...revenue,
        reference: "Different reference",
      }),
    ),
  ]);
  assert.equal(duplicate.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    duplicate.filter(
      (x) =>
        x.status === "rejected" && /GROWTH_DUPLICATE/.test(x.reason.message),
    ).length,
    1,
  );
  assert.equal(
    await sql(
      "select count(*) from business_growth_records where record_type='revenue'",
    ),
    "1",
  );
  console.log(
    "PASS 7 multi-session PostgreSQL financial CAS, duplicate and replay assertions. Disposable synthetic database only.",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
