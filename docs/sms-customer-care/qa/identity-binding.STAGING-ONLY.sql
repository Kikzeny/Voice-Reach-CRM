-- STAGING ONLY: isolated project jojgdfpmaxvbhobjrsbm. Never part of Production migration order.
-- No identity impersonation: synthetic fixtures belong to the actual Development tenant.
begin;
do $$
declare r record;definition text;
begin
 if exists(select 1 from public.isv_sms_assignments where owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K') or exists(select 1 from public.customer_care_sms_policy) then raise exception 'STOP: non-QA sender/policy present';end if;
 for r in select c.oid,c.conname,t.relname from pg_constraint c join pg_class t on t.oid=c.conrelid where t.relnamespace='public'::regnamespace and c.conname in ('isv_registration_kind_check','isv_consent_registration_reference_check','customer_care_console_scope','customer_care_sms_policy_owner_id_check') loop
  definition=pg_get_constraintdef(r.oid);
  if position('user_3K3RSKGuUrGj35waMWovWke7S9K' in definition)>0 then
   definition=replace(definition,'user_3K3RSKGuUrGj35waMWovWke7S9K','user_3DtieiME67vmIjG2ydql23Q1PiK');
   execute format('alter table public.%I drop constraint %I',r.relname,r.conname);
   execute format('alter table public.%I add constraint %I %s',r.relname,r.conname,definition);
  elsif position('user_3DtieiME67vmIjG2ydql23Q1PiK' in definition)=0 then raise exception 'Unexpected QA constraint';end if;
 end loop;
 for r in select oid from pg_proc where pronamespace='public'::regnamespace and proname in ('customer_care_sms_reserve','customer_care_consent_review') loop
  definition=pg_get_functiondef(r.oid);
  if position('user_3K3RSKGuUrGj35waMWovWke7S9K' in definition)>0 then execute replace(definition,'user_3K3RSKGuUrGj35waMWovWke7S9K','user_3DtieiME67vmIjG2ydql23Q1PiK');
  elsif position('user_3DtieiME67vmIjG2ydql23Q1PiK' in definition)=0 then raise exception 'Unexpected QA function';end if;
 end loop;
end $$;
commit;
