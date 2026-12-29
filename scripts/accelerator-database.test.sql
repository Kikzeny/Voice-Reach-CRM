-- Execute ONLY against a clean isolated QA DB with this migration already
-- applied (no provider, network, or real CRM contact). All fixtures rollback.
begin;
set local plpgsql.check_asserts = on;
set local role service_role;
do $test$
declare
  o1 text := 'qa_accel_'||replace(gen_random_uuid()::text,'-','');
  o2 text := 'qa_other_'||replace(gen_random_uuid()::text,'-','');
  e1 text := o1||'_01@example.test';
  e2 text := o1||'_02@example.test';
  e3 text := o1||'_03@example.test';
  e4 text := o1||'_04@example.test';
  e5 text := o1||'_05@example.test';
  req1 uuid := gen_random_uuid();
  req2 uuid := gen_random_uuid();
  req3 uuid := gen_random_uuid();
  req4 uuid := gen_random_uuid();
  lead1 uuid;
  lead2 uuid;
  provider text := 'synthetic_'||gen_random_uuid()::text;
  event_id text := 'synthetic_event_'||gen_random_uuid()::text;
  h1 text := md5(e1||'confirm')||md5(e1||'confirm_2');
  u1 text := md5(e1||'unsub')||md5(e1||'unsub_2');
  h2 text := md5(e2||'confirm')||md5(e2||'confirm_2');
  u2 text := md5(e2||'unsub')||md5(e2||'unsub_2');
  h3 text := md5(e3||'confirm')||md5(e3||'confirm_2');
  u3 text := md5(e3||'unsub')||md5(e3||'unsub_2');
  h4 text := md5(e4||'confirm')||md5(e4||'confirm_2');
  u4 text := md5(e4||'unsub')||md5(e4||'unsub_2');
  d1 text := repeat('1',64);
  d2 text := repeat('2',64);
  r jsonb;
  c uuid;
  i integer;
  x text;
  rx uuid;
  a jsonb := '{"utm_source":"synthetic-qa","disclosure":"synthetic consent text"}'::jsonb;
begin
  if exists(select 1 from public.accelerator_requests where created_at >= now()-interval '24 hours') then
    raise exception 'Requires clean isolated QA database: active acquisition requests exist';
  end if;

  -- No anon/authenticated access, service role only.
  assert not has_table_privilege('anon','public.accelerator_leads','SELECT');
  assert not has_table_privilege('authenticated','public.accelerator_leads','INSERT');
  assert not has_table_privilege('anon','public.accelerator_requests','SELECT');
  assert not has_table_privilege('authenticated','public.accelerator_events','INSERT');
  assert not has_function_privilege('anon','public.accelerator_begin(text,uuid,text,text,boolean,text,jsonb,text,text,text)','EXECUTE');
  assert not has_function_privilege('authenticated','public.accelerator_preference(text,text,text)','EXECUTE');
  assert not has_function_privilege('anon','public.accelerator_provider_event(text,text,text,text)','EXECUTE');
  assert has_function_privilege('service_role','public.accelerator_record(text,uuid,text)','EXECUTE');
  assert (select count(*)=3 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('accelerator_leads','accelerator_requests','accelerator_events') and c.relrowsecurity);

  -- Download/kit email not contingent on marketing selection. No generic consent.
  r := public.accelerator_begin(o1,req1,upper(e1),'QA Fictional',false,'qa.1',a,d1,null,u1);
  assert (r->>'send')::boolean and not (r->>'includeConfirmation')::boolean;
  lead1 := (r->>'leadId')::uuid;
  assert (select marketing_state='not_requested' and email=e1 from public.accelerator_leads where id=lead1);
  select contact_id into c from public.accelerator_leads where id=lead1;
  assert (select owner_id=o1 and phone='' and email=e1 and not dnc from public.contacts where id=c);
  assert (select count(*)=1 and bool_and(status='Unknown') from public.consent_records where contact_id=c and owner_id=o1);
  assert (select attribution->>'disclosure'='synthetic consent text' from public.accelerator_requests where request_id=req1);
  r := public.accelerator_begin(o1,req1,e1,'QA Fictional',false,'qa.1',a,d1,null,u1);
  assert (r->>'send')::boolean and (r->>'leadId')::uuid=lead1;
  assert (select count(*)=1 from public.accelerator_requests where request_id=req1);
  begin
    perform public.accelerator_begin(o1,req1,e1,'QA Fictional',false,'qa.1',a,d2,null,u1);
    raise exception 'expected digest conflict';
  exception when invalid_parameter_value then assert sqlerrm='request_conflict'; end;

  r := public.accelerator_begin(o1,req2,e1,'QA Fictional',true,'qa.1',a,d2,h1,u1);
  assert (r->>'send')::boolean and (r->>'includeConfirmation')::boolean and (r->>'leadId')::uuid=lead1;
  assert (select marketing_state='pending' and pending_request_id=req2 and confirm_expires_at>now()+interval '47 hours' from public.accelerator_leads where id=lead1);
  assert not (public.accelerator_preference(o1,h1,'confirm')->>'ok')::boolean; -- no matching acceptance yet
  assert (public.accelerator_record(o1,req2,provider||'_confirm')->>'ok')::boolean;
  assert not (public.accelerator_preference(o2,h1,'confirm')->>'ok')::boolean;
  assert (public.accelerator_preference(o1,h1,'confirm')->>'ok')::boolean;
  assert (select marketing_state='confirmed' and confirmed_at is not null and confirmed_request_id=req2
    and pending_request_id is null from public.accelerator_leads where id=lead1);
  assert (select a.attribution->>'disclosure'='synthetic consent text' and a.marketing_requested from public.accelerator_leads l join public.accelerator_requests a on a.request_id=l.confirmed_request_id where l.id=lead1);
  assert (select count(*)=1 from public.contacts where owner_id=o1 and email=e1);
  assert (select count(*)=0 from public.consent_records where owner_id=o1 and contact_id=c and status='Yes');
  begin
    perform public.accelerator_begin(o1,gen_random_uuid(),e1,'QA Fictional',false,'qa.1',a,d1,null,u1);
    raise exception 'expected address limit';
  exception when raise_exception then assert sqlerrm='rate_limited'; end;
  -- Later unchecked retry cannot overwrite confirmed state.
  r := public.accelerator_begin(o1,req1,e1,'QA Fictional',false,'qa.1',a,d1,null,u1);
  assert (select marketing_state='confirmed' from public.accelerator_leads where id=lead1);
  assert not (public.accelerator_preference(o2,u1,'unsubscribe')->>'ok')::boolean;
  assert (public.accelerator_preference(o1,u1,'unsubscribe')->>'ok')::boolean;
  assert (public.accelerator_preference(o1,u1,'unsubscribe')->>'ok')::boolean;
  assert (select marketing_state='suppressed' and suppressed_at is not null and suppression_reason='unsubscribe'
      and confirmed_at is not null and confirmed_request_id=req2 from public.accelerator_leads where id=lead1);

  -- Provider callback must correlate by exact persisted reference and owner.
  r := public.accelerator_begin(o1,req3,e2,'QA Provider',true,'qa.1',a,d1,h2,u2);
  lead2 := (r->>'leadId')::uuid;
  assert (r->>'includeConfirmation')::boolean;
  r := public.accelerator_provider_event(o1,event_id,provider,'email.delivered');
  assert (r->>'retry')::boolean;
  assert not exists(select 1 from public.accelerator_events where provider_event_id=event_id);
  assert (public.accelerator_record(o1,req3,provider)->>'ok')::boolean;
  assert (public.accelerator_record(o1,req3,provider)->>'ok')::boolean;
  r := public.accelerator_begin(o1,req3,e2,'QA Provider',true,'qa.1',a,d1,h2,u2);
  assert (r->>'alreadyAccepted')::boolean and not (r->>'send')::boolean;
  begin
    perform public.accelerator_record(o1,req3,provider||'_foreign');
    raise exception 'expected provider conflict';
  exception when invalid_parameter_value then assert sqlerrm='provider_reference_conflict'; end;
  r := public.accelerator_provider_event(o2,event_id,provider,'email.delivered');
  assert (r->>'retry')::boolean;
  r := public.accelerator_provider_event(o1,event_id,provider,'email.delivered');
  assert (r->>'ok')::boolean and not (r->>'duplicate')::boolean;
  r := public.accelerator_provider_event(o1,event_id,provider,'email.delivered');
  assert (r->>'ok')::boolean and (r->>'duplicate')::boolean;
  assert (select count(*)=1 from public.accelerator_events where provider_event_id=event_id);
  begin
    perform public.accelerator_provider_event(o1,event_id,provider,'email.complained');
    raise exception 'expected event conflict';
  exception when invalid_parameter_value then assert sqlerrm='provider_event_conflict'; end;
  assert (public.accelerator_provider_event(o1,event_id||'_complaint',provider,'email.complained')->>'ok')::boolean;
  assert (select marketing_state='suppressed' and provider_blocked and suppressed_at is not null and suppression_reason='provider_complaint' from public.accelerator_leads where id=lead2);
  assert not (public.accelerator_preference(o1,h2,'confirm')->>'ok')::boolean;
  assert (public.accelerator_provider_event(o1,event_id||'_late',provider,'email.delivered')->>'ok')::boolean;
  assert (select delivery_status='complained' from public.accelerator_requests where request_id=req3);
  r := public.accelerator_begin(o1,gen_random_uuid(),e2,'QA Provider',true,'qa.1',a,d1,h2,u2);
  assert not (r->>'send')::boolean and not (r->>'includeConfirmation')::boolean;
  assert (select marketing_state='suppressed' from public.accelerator_leads where id=lead2);

  -- Existing duplicate with DNC wins. Do not mutate or invent consent.
  insert into public.contacts(owner_id,first_name,phone,email,dnc) values(o1,'QA Existing','',upper(e3),true);
  r := public.accelerator_begin(o1,gen_random_uuid(),e3,'QA Reused',true,'qa.1',a,d1,h3,u3);
  assert not (r->>'send')::boolean and not (r->>'includeConfirmation')::boolean;
  assert (select marketing_state='suppressed' and suppression_reason='crm_opt_out' from public.accelerator_leads where id=(r->>'leadId')::uuid);
  assert (select count(*)=1 and bool_and(dnc) from public.contacts where owner_id=o1 and lower(email)=e3);

  r := public.accelerator_begin(o1,req4,e4,'QA Expired',true,'qa.1',a,d1,h4,u4);
  assert (public.accelerator_record(o1,req4,provider||'_expired')->>'ok')::boolean;
  update public.accelerator_leads set confirm_expires_at=now()-interval '1 second' where id=(r->>'leadId')::uuid;
  assert not (public.accelerator_preference(o1,h4,'confirm')->>'ok')::boolean;
  assert (select marketing_state='pending' from public.accelerator_leads where id=(r->>'leadId')::uuid);
  assert (public.accelerator_provider_event(o1,event_id||'_bounce',provider||'_expired','email.bounced')->>'ok')::boolean;
  assert (select provider_blocked and marketing_state='suppressed' and suppression_reason='provider_bounce' from public.accelerator_leads where id=(r->>'leadId')::uuid);

  -- Foreign workspace same email never attached/read/updated.
  insert into public.contacts(owner_id,first_name,phone,email,dnc) values(o2,'QA Foreign','',e5,true);
  r := public.accelerator_begin(o1,gen_random_uuid(),e5,'',false,'qa.1',a,d1,null,md5(e5)||md5(e5||'_u'));
  assert (r->>'send')::boolean;
  assert (select x.owner_id=o1 and not x.dnc and x.first_name='Kit requester' and l.name='' from public.accelerator_leads l join public.contacts x on x.id=l.contact_id where l.id=(r->>'leadId')::uuid);
  assert (select count(*)=1 and bool_and(dnc) from public.contacts where owner_id=o2 and email=e5);
  -- Explicit synthetic QA owner's enabled allowance cap must hold even where
  -- the isolated DB omits the released Production contact allowance trigger.
  insert into public.contact_allowance_overrides(owner_id,contacts_limit,enabled,workspace_reference,clerk_environment,identity_verified_at,approved_by,reason)
    values(o2,1,true,'isolated-fixture','test',now(),'isolated-fixture','synthetic SQL test only');
  begin
    x:=o2||'_over_limit@example.test';
    perform public.accelerator_begin(o2,gen_random_uuid(),x,'QA Over Limit',false,'qa.1',a,d1,null,md5(x)||md5(x||'_u'));
    raise exception 'expected owner allowance cap';
  exception when raise_exception then assert sqlerrm='contact_allowance_exceeded'; end;


  begin
    perform public.accelerator_begin(o2,req3,e2,'QA Foreign',true,'qa.1',a,d1,h2,u2);
    raise exception 'expected cross-owner idempotency conflict';
  exception when invalid_parameter_value then assert sqlerrm='request_conflict'; end;

  update public.accelerator_requests set created_at=now()-interval '61 minutes' where request_id=req1;
  begin
    perform public.accelerator_begin(o1,req1,e1,'QA Fictional',false,'qa.1',a,d1,null,u1);
    raise exception 'expected expired request';
  exception when invalid_parameter_value then assert sqlerrm='request_expired'; end;
  update public.accelerator_requests set created_at=now() where request_id=req1;

  -- Lock-backed hourly and rolling 24-hour ceilings. All fixture writes rollback.
  for i in 1..3 loop
    x:=o1||'_hour'||i||'@example.test';
    perform public.accelerator_begin(o1,gen_random_uuid(),x,'QA Rate',false,'qa.1',a,d1,null,md5(x)||md5(x||'_u'));
  end loop;
  assert (select count(*)=10 from public.accelerator_requests where owner_id=o1);
  begin
    x := o1||'_hour_denied@example.test';
    perform public.accelerator_begin(o1,gen_random_uuid(),x,'QA Rate',false,'qa.1',a,d1,null,md5(x)||md5(x||'_u'));
    raise exception 'expected hourly limit';
  exception when raise_exception then assert sqlerrm='rate_limited'; end;
  update public.accelerator_requests set created_at=now()-interval '2 hours' where owner_id=o1;
  for i in 1..40 loop
    x:=o1||'_day'||i||'@example.test'; rx:=gen_random_uuid();
    perform public.accelerator_begin(o1,rx,x,'QA Daily',false,'qa.1',a,d1,null,md5(x)||md5(x||'_u'));
    update public.accelerator_requests set created_at=now()-interval '2 hours' where request_id=rx and owner_id=o1;
  end loop;
  assert (select count(*)=50 from public.accelerator_requests where owner_id=o1);
  begin
    x:=o1||'_day_denied@example.test';
    perform public.accelerator_begin(o1,gen_random_uuid(),x,'QA Daily',false,'qa.1',a,d1,null,md5(x)||md5(x||'_u'));
    raise exception 'expected daily limit';
  exception when raise_exception then assert sqlerrm='rate_limited'; end;

  raise notice 'Accelerator database tests PASS (synthetic fixtures; rollback follows)';
end
$test$;
-- Force deferred evidence linkage checks before rollback.
set constraints all immediate;
rollback;
