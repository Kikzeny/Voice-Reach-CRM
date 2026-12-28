/* Dedicated disposable loopback database only. Never accepts a hosted/Postgres URL. */
const { spawn } = require("node:child_process"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
if (
  process.env.MYARI_PIPELINE_PG_TEST !== "1" ||
  process.env.PGHOST !== "127.0.0.1" ||
  process.env.PGDATABASE !== "myari_pipeline_test"
)
  throw Error("Explicit disposable loopback pipeline database required.");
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
        "myari_pipeline_test",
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
    "create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role;create table contacts(id uuid primary key,owner_id text,type text,first_name text);grant select,update on contacts to service_role;create table audit_logs(id uuid default gen_random_uuid(),owner_id text,action text,entity_type text,entity_id uuid,metadata jsonb);grant insert on audit_logs to service_role;alter default privileges in schema public grant all on tables to anon,authenticated,service_role;",
  );
  for (const file of [
    "20261205233246_customizable_contact_pipeline.sql",
    "20261205235627_pipeline_group_identity.sql",
  ])
    await sql(fs.readFileSync("supabase/migrations/" + file, "utf8"));
  const contact = "00000000-0000-4000-8000-000000000001";
  await sql(
    `insert into contacts values('${contact}','a','Cold Lead','Synthetic');set role service_role;select manage_contact_pipeline('a',gen_random_uuid(),'initialize','{}');`,
  );
  const stages = JSON.parse(
    await sql(
      "select json_agg(json_build_object('id',id,'kind',system_stage)) from contact_pipeline_stages where owner_id='a'",
    ),
  );
  const move = (stage) =>
    sql(
      `set role service_role;select manage_contact_pipeline('a',gen_random_uuid(),'move',jsonb_build_object('contactId','${contact}','stageId','${stage}','expectedType','Cold Lead','expectedPositionVersion',0));`,
    );
  const results = await Promise.allSettled([
    move(stages.find((s) => s.kind === "active-lead").id),
    move(stages.find((s) => s.kind === "past-client").id),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    results.filter(
      (r) =>
        r.status === "rejected" &&
        r.reason.message.includes("PIPELINE_CONFLICT"),
    ).length,
    1,
  );
  assert.equal(
    await sql(
      `select version from contact_pipeline_positions where contact_id='${contact}'`,
    ),
    "1",
  );
  assert.equal(
    await sql(
      "select count(*) from audit_logs where action='CONTACT_PIPELINE_STAGE_CHANGED'",
    ),
    "1",
  );
  const operation = "00000000-0000-4000-8000-000000000009";
  const save = () =>
    sql(
      `set role service_role;select manage_contact_pipeline('a','${operation}','save','{"id":"00000000-0000-4000-8000-000000000010","expectedVersion":0,"name":"Offer","color":"#29465B","systemStage":"active-lead"}');`,
    );
  const replay = await Promise.all([save(), save()]);
  assert.equal(replay[0], replay[1]);
  assert.equal(
    await sql(
      "select count(*) from contact_pipeline_stages where name='Offer'",
    ),
    "1",
  );
  console.log(
    JSON.stringify({
      result: "PASS",
      checks: 6,
      scope:
        "Real PostgreSQL concurrent move CAS, single audit/version and concurrent operation replay",
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
