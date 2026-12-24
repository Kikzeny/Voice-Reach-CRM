const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname,'../supabase/migrations/20261223203000_realtor_accelerator.sql'),'utf8');
const cases = readFileSync(join(__dirname,'accelerator-database.test.sql'),'utf8');

test('additive service-role-only tables/RLS and SECURITY INVOKER functions', () => {
  for (const name of ['accelerator_leads','accelerator_requests','accelerator_events']) {
    assert.match(source,new RegExp(`create table public\\.${name} \\(`,'i'));
    assert.match(source,new RegExp(`alter table public\\.${name} enable row level security`,'i'));
  }
  assert.equal((source.match(/security invoker/g)||[]).length,4);
  assert.doesNotMatch(source,/security definer/i);
  assert.match(source,/revoke all on public\.accelerator_leads,public\.accelerator_requests,public\.accelerator_events from public,anon,authenticated/);
  assert.match(source,/foreign key\(lead_id,owner_id\) references public\.accelerator_leads\(id,owner_id\)/);
  assert.doesNotMatch(source,/grant .* to (?:anon|authenticated)/i);
});
test('owner-scoped preferences/events, receipt conflict and fail-closed dispatch', () => {
  assert.match(source,/accelerator_preference\(p_owner text,p_hash text,p_action text\)/);
  assert.match(source,/where owner_id=p_owner and unsub_hash=p_hash for update/);
  assert.match(source,/where owner_id=p_owner and confirm_hash=p_hash for update/);
  assert.match(source,/accelerator_provider_event\(p_owner text,p_event text,p_provider text,p_type text\)/);
  assert.match(source,/where owner_id=p_owner and provider_message_id=p_provider for update/);
  assert.match(source,/request_conflict/);
  assert.match(source,/'matched',false,'retry',true/);
  assert.match(source,/provider_message_id text unique/);
});
test('address canonicalization, allowance, atomic limits, no generic confirmed consent', () => {
  assert.match(source,/unique\(owner_id,email\)/);
  assert.match(source,/lower\(btrim\(email\)\)=v_email/);
  assert.match(source,/pg_advisory_xact_lock/);
  assert.match(source,/created_at>=v_now-interval '1 hour'\)>=10/);
  assert.match(source,/created_at>=v_now-interval '24 hours'\)>=50/);
  assert.match(source,/l.email=v_email and r.created_at>=v_now-interval '24 hours'\)>=2/);
  assert.match(source,/v_now\+interval '48 hours'/);
  assert.match(source,/confirmed_request_id=pending_request_id/);
  assert.match(source,/foreign key\(pending_request_id,id,owner_id\)/);
  assert.match(source,/foreign key\(confirmed_request_id,id,owner_id\)/);
  assert.match(source,/case when v_name='' then 'Kit requester'/);
  assert.match(source,/contact_allowance_exceeded/);
  assert.match(source,/values\(p_owner,v_contact,'Unknown'/);
  assert.doesNotMatch(source,/insert into public\.consent_records[\s\S]{0,180}'Yes'/);
});
test('fixture is rollback-only and covers all intended database behavior', () => {
  assert.match(cases,/begin;/);
  assert.match(cases,/rollback;/);
  for(const coverage of ['request_conflict','provider_reference_conflict','provider_event_conflict','rate_limited','request_expired','marketing_state=\'confirmed\'','marketing_state=\'suppressed\'','foreign workspace']) {
    assert.ok(cases.toLowerCase().includes(coverage.toLowerCase()),coverage);
  }
});
