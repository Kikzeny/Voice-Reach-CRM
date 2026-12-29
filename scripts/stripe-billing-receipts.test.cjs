// Actual Postgres-compatible PGlite regression; no network, Stripe credentials or production data.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");

(async () => {
  const db = new PGlite();
  try {
    // The in-memory clock can give successive writes the same timestamp, leaving UUIDs to decide their order.
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create sequence public.test_audit_log_order;
      grant usage on sequence public.test_audit_log_order to service_role;
      create table public.audit_logs (
        id uuid primary key default gen_random_uuid(), owner_id text not null,
        action text not null, entity_type text not null, metadata jsonb not null,
        created_at timestamptz not null default (
          timestamptz '2026-12-23 00:00:00+00' + nextval('public.test_audit_log_order') * interval '1 microsecond'
        )
      ); grant select,insert on public.audit_logs to service_role;`);
    await db.exec(fs.readFileSync(path.resolve(__dirname, "../supabase/migrations/20261223060000_stripe_billing_receipts.sql"), "utf8"));
    await db.exec(fs.readFileSync(path.resolve(__dirname, "../supabase/migrations/20261228195000_stripe_billing_pause_receipts.sql"), "utf8"));
    const defaults = {profile:{fullName:""}, workspace:{name:"New"}, team:[], billing:{voiceMinutesUsed:0}};
    const billing = (planId, price, status) => ({planId,planName:planId,monthlyPrice:price,subscriptionStatus:status,voiceMinutesLimit:100,voiceMinutesUsed:0});
    const run = async (id, created, owner, customer, b, type = "customer.subscription.updated") => (
      await db.query("select public.apply_stripe_billing_event($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb) as result",
        [id,type,created,owner,customer,JSON.stringify(b),JSON.stringify(defaults)])
    ).rows[0].result;
    const count = async (owner, action) => Number((await db.query("select count(*) as n from audit_logs where owner_id=$1 and action=$2",[owner,action])).rows[0].n);
    const latest = async owner => (await db.query("select metadata->'settings' as settings from audit_logs where owner_id=$1 and action='SETTINGS_SAVED' order by created_at desc,id desc limit 1",[owner])).rows[0].settings;

    assert.equal(await run("evt_first",100,"owner_a","cus_a",billing("starter",65,"trialing")),"applied");
    assert.equal(await run("evt_first",100,"owner_a","cus_a",billing("starter",65,"trialing")),"duplicate");
    assert.equal(await count("owner_a","SETTINGS_SAVED"),1);
    assert.equal(await count("owner_a","STRIPE_CUSTOMER"),1);
    assert.equal((await latest("owner_a")).billing.monthlyPrice,65);
    await assert.rejects(run("evt_first",100,"owner_b","cus_b",billing("pro",215,"active")),/OWNER_CONFLICT/);
    assert.equal(await count("owner_b","SETTINGS_SAVED"),0);
    await assert.rejects(run("evt_wrong_customer",101,"owner_a","cus_other",billing("pro",215,"active")),/CUSTOMER_CONFLICT/);

    const edited=await latest("owner_a");edited.profile.fullName="QA Agent";edited.team=[{id:"owner_a",role:"owner"}];edited.billing.voiceMinutesUsed=17;
    await db.query("insert into audit_logs(owner_id,action,entity_type,metadata) values('owner_a','SETTINGS_SAVED','user_settings',$1::jsonb)",[JSON.stringify({settings:edited})]);
    assert.equal(await run("evt_upgrade",102,"owner_a","cus_a",billing("growth",115,"active")),"applied");
    let value=await latest("owner_a");
    assert.equal(value.profile.fullName,"QA Agent");
    assert.deepEqual(value.team,edited.team);
    assert.equal(value.billing.voiceMinutesUsed,17);
    assert.equal(value.billing.monthlyPrice,115);
    assert.equal(await run("evt_late",101,"owner_a","cus_a",billing("starter",65,"trialing")),"stale");
    assert.equal((await latest("owner_a")).billing.monthlyPrice,115);
    assert.equal(await run("evt_cancel",103,"owner_a","cus_a",billing("growth",115,"canceled")),"applied");
    assert.equal((await latest("owner_a")).billing.subscriptionStatus,"canceled");
    assert.equal(await run("evt_b",100,"owner_b","cus_b",billing("pro",199,"active")),"applied");
    assert.equal((await latest("owner_b")).billing.monthlyPrice,199);
    assert.equal((await latest("owner_a")).billing.subscriptionStatus,"canceled");

    // Failed projection must not consume the event or create a partial customer link.
    await db.exec(`alter table audit_logs add constraint test_reject_billing check(owner_id <> 'owner_c' or action <> 'SETTINGS_SAVED');`);
    await assert.rejects(run("evt_retry",100,"owner_c","cus_c",billing("starter",49,"active")));
    assert.equal(await count("owner_c","STRIPE_CUSTOMER"),0);
    assert.equal(Number((await db.query("select count(*) from stripe_billing_webhook_receipts where event_id='evt_retry'")).rows[0].count),0);
    await db.exec("alter table audit_logs drop constraint test_reject_billing");
    assert.equal(await run("evt_retry",100,"owner_c","cus_c",billing("starter",49,"active")),"applied");
    for(const role of ["anon","authenticated"]){
      await db.exec("set role "+role);
      await assert.rejects(db.query("select * from stripe_billing_webhook_receipts"), /permission denied/);
      await assert.rejects(run("evt_forbidden",100,"owner_c","cus_c",billing("starter",49,"active")),/permission denied/);
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    assert.equal(await run("evt_service",104,"owner_a","cus_a",billing("starter",49,"active")),"applied");
    assert.equal(await run("evt_service",104,"owner_a","cus_a",billing("starter",49,"active")),"duplicate");
    const lifecycle = (id, created, status, type) =>
      run(id, created, "owner_trial", "cus_trial", billing("starter", 65, status), type);
    assert.equal(await lifecycle("evt_trial", 100, "trialing", "customer.subscription.created"), "applied");
    assert.equal(await lifecycle("evt_pause", 101, "paused", "customer.subscription.paused"), "applied");
    assert.equal(await lifecycle("evt_failed", 102, "paused", "invoice.payment_failed"), "applied");
    assert.equal((await latest("owner_trial")).billing.subscriptionStatus, "paused");
    assert.equal(await lifecycle("evt_resume", 103, "active", "customer.subscription.resumed"), "applied");
    assert.equal(await lifecycle("evt_old_pause", 102, "paused", "customer.subscription.updated"), "stale");
    assert.equal(await lifecycle("evt_resume", 103, "active", "customer.subscription.resumed"), "duplicate");
    assert.equal((await latest("owner_trial")).billing.subscriptionStatus, "active");
    await db.exec("reset role");
    assert.equal((await latest("owner_a")).billing.monthlyPrice,49);
    console.log("Stripe receipt SQL: pause and resume, duplicate, retry atomicity, stale event, upgrade/downgrade, tenant isolation, and role denial passed");
  } finally { await db.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
