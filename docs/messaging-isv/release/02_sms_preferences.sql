-- Apply after 00_tollfree_compatibility. No backfill or change to live switches.
begin;
-- Preserve the deployed engagement enum; explicitly admit the SMS-only
-- queue receipt emitted by isv_claim_service_reply. Without this, real
-- PostgreSQL rolls back a valid reply reservation even though the fixture passes.
alter table public.engagement_events
 drop constraint engagement_events_event_type_check,
 add constraint engagement_events_event_type_check check (
  event_type in ('delivered','listened','clicked','opened','replied','callback','opt_out','blocked','failed','task_completed')
  or (event_type='queued' and channel is not distinct from 'sms')
 );
alter table public.isv_inbound_messages add column preference text,
 add column stop_proof jsonb;
create index isv_sms_preferences on public.isv_inbound_messages(owner_id,assignment_id,phone,created_at desc)
 where kind='stop' or preference is not null;

-- Preserve the existing atomic receipt, history, cancellation and duplicate handling.
-- Only the signed webhook invokes this wrapper. Never infer ownership of legacy blocks.
create function public.isv_receive_preference(p_owner text,p_assignment uuid,p_sid text,p_hash text,
 p_phone text,p_body text,p_kind text,p_received timestamptz,p_account text,p_number text)
returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 a public.isv_sms_assignments;
 c public.contacts;
 prior public.isv_inbound_messages;
 grant_row public.isv_sms_consent;
 proof jsonb;
 contact_version text;
 matched uuid;
 version_key text;
 outcome text := 'permission_required';
begin
 select * into strict a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active;
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||a.business_id||':'||p_phone,0));
 select * into strict a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active
   and account_sid=p_account and from_number=p_number for share;
 if p_kind not in ('stop','start','join') or p_kind is null then raise exception 'Invalid preference'; end if;
 select * into prior from public.isv_inbound_messages where owner_id=p_owner and assignment_id=a.id
   and phone=p_phone and kind='stop' order by created_at desc limit 1;
 select case when count(*)=1 then (array_agg(id))[1] end into matched from public.contacts
  where owner_id=p_owner and (case when length(regexp_replace(phone,'[^0-9]','','g'))=10
  then '1'||regexp_replace(phone,'[^0-9]','','g') else regexp_replace(phone,'[^0-9]','','g') end)=substring(p_phone from 2);
 select * into c from public.contacts where owner_id=p_owner and id=matched for update;
 select xmin::text into contact_version from public.contacts where id=matched and owner_id=p_owner;
 if not public.isv_receive_sms(p_owner,a.id,p_sid,p_hash,p_phone,p_body,
       case when p_kind='stop' then 'stop' else 'reply' end,null) then return false; end if;
 if not exists(select 1 from public.isv_inbound_messages where account_sid=p_account and message_sid=p_sid
    and contact_id=matched) then matched:=null; end if;

 if p_kind='stop' then
  outcome:='stopped';
  -- Broad DNC requests, unrelated blocks and unmatched contacts are never auto-cleared.
  if matched is not null and upper(trim(p_body)) in ('STOP','END','CANCEL','QUIT','UNSUBSCRIBE','REVOKE','OPTOUT') then
   select jsonb_build_object('contact',t.xmin::text,'managed',m.xmin::text,'sms',s.xmin::text,
      'source',m.source_message_sid,'registration',coalesce(a.campaign_sid,a.tollfree_verification_sid))
    into proof from public.contacts t, public.isv_sms_suppressions m, public.communication_suppressions s
    where t.id=matched and t.owner_id=p_owner and m.owner_id=p_owner and m.business_id=a.business_id
     and m.phone=p_phone and s.owner_id=p_owner and s.phone=p_phone and s.channel='sms'
     and s.reason='Sender-specific STOP received' and a.approved_purpose='service'
     and ((not coalesce(c.dnc,false) and not coalesce(c.opt_out_requested,false)
       and m.source_message_sid=p_sid and m.xmin=s.xmin and t.xmin=s.xmin)
      or (prior.contact_id=matched and prior.stop_proof->>'contact'=contact_version
       and prior.stop_proof->>'managed'=m.xmin::text and prior.stop_proof->>'sms'=s.xmin::text
       and prior.stop_proof->>'registration'=coalesce(a.campaign_sid,a.tollfree_verification_sid)));
  end if;
 elsif matched is not null and p_received between now()-interval '15 minutes' and now()
  and (prior.created_at is null or p_received>prior.created_at)
  and a.approved_purpose='service' and a.registration_status='approved' and a.number_associated
  and a.verification_source='twilio_api' and a.verified_at between now()-interval '24 hours' and now() then
  select setup_version into version_key from public.isv_sending_businesses
   where owner_id=p_owner and id=a.business_id and verified_at is not null for share;
  select * into grant_row from public.isv_sms_consent where owner_id=p_owner and business_id=a.business_id
   and contact_id=matched and phone=p_phone and purpose='service'
   and campaign_sid is not distinct from a.campaign_sid
   and tollfree_verification_sid is not distinct from a.tollfree_verification_sid
   order by captured_at desc,created_at desc limit 1;
  if p_kind='join' and a.campaign_sid is not null and version_key ~ '^[a-f0-9]{64}$'
   and upper(trim(p_body))='JOIN '||upper(left(version_key,12))
   and not coalesce(c.dnc,false) and not coalesce(c.opt_out_requested,false)
   and (grant_row.id is null or grant_row.status='granted' and grant_row.captured_at<p_received)
   and not exists(select 1 from public.communication_suppressions where owner_id=p_owner and phone=p_phone and channel='sms')
   and not exists(select 1 from public.isv_sms_suppressions where owner_id=p_owner and phone=p_phone) then
    insert into public.isv_sms_consent(owner_id,business_id,contact_id,campaign_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at)
    values(p_owner,a.business_id,matched,a.campaign_sid,p_phone,'service','granted','handset_service_v1','service-v1:'||version_key,'inbound:'||p_sid,p_received);
    outcome:='joined';
  elsif p_kind='start' and upper(trim(p_body)) in ('START','UNSTOP')
   and not coalesce(c.dnc,false) and not coalesce(c.opt_out_requested,false)
   and grant_row.status='granted' and grant_row.source='handset_service_v1'
   and grant_row.disclosure_version='service-v1:'||version_key and grant_row.captured_at<p_received
   and a.campaign_sid is not null and not exists(select 1 from public.communication_suppressions
     where owner_id=p_owner and phone=p_phone and channel='sms') then
    delete from public.isv_sms_suppressions m where m.owner_id=p_owner and m.business_id=a.business_id
     and m.phone=p_phone and m.suppressed_at<p_received and exists(
      select 1 from public.isv_sms_dispatches d where d.owner_id=p_owner and d.assignment_id=a.id
       and d.phone=p_phone and d.contact_id=matched and m.source_message_sid='21610:'||d.operation_key
       and d.service_charge_micros is not null);
    if found then outcome:='renewed'; end if;
  elsif p_kind='start' and upper(trim(p_body)) in ('START','UNSTOP')
   and prior.contact_id=matched and prior.stop_proof->>'contact'=contact_version
   and prior.stop_proof->>'registration'=coalesce(a.campaign_sid,a.tollfree_verification_sid)
   and grant_row.status='granted' and grant_row.captured_at<prior.created_at
   and grant_row.source='handset_service_v1' and grant_row.disclosure_version='service-v1:'||version_key
   and grant_row.proof_reference<>'' and a.campaign_sid is not null
   and not exists(select 1 from public.isv_sms_consent where owner_id=p_owner and phone=p_phone
    and (purpose<>'service' or campaign_sid is distinct from a.campaign_sid) and status='granted')
   and not exists(select 1 from public.isv_sms_suppressions where owner_id=p_owner and phone=p_phone and business_id<>a.business_id)
   and exists(select 1 from public.isv_sms_suppressions where owner_id=p_owner and phone=p_phone and business_id=a.business_id
     and xmin::text=prior.stop_proof->>'managed' and source_message_sid=prior.stop_proof->>'source' for update)
   and exists(select 1 from public.communication_suppressions where owner_id=p_owner and phone=p_phone and channel='sms'
     and xmin::text=prior.stop_proof->>'sms' and reason='Sender-specific STOP received' for update) then
    delete from public.isv_sms_suppressions where owner_id=p_owner and business_id=a.business_id and phone=p_phone;
    delete from public.communication_suppressions where owner_id=p_owner and phone=p_phone and channel='sms';
    update public.contacts set dnc=false,opt_out_requested=false,updated_at=now() where owner_id=p_owner and id=matched;
    outcome:='renewed';
  end if;
 end if;
 update public.isv_inbound_messages set preference=outcome,stop_proof=proof where account_sid=p_account and message_sid=p_sid;
 insert into public.isv_sms_audit(owner_id,assignment_id,event,reference) values(p_owner,a.id,'SMS_'||upper(outcome),p_sid);
 return true;
end $$;
revoke all on function public.isv_receive_preference(text,uuid,text,text,text,text,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.isv_receive_preference(text,uuid,text,text,text,text,text,timestamptz,text,text) to service_role;

-- Reserve the full quoted upper bound even for ambiguous submissions. Never retry.
alter table public.isv_sms_dispatches add column service_charge_micros bigint,
 add column service_body text;
create function public.isv_claim_service_reply(p_owner text,p_assignment uuid,p_contact uuid,p_phone text,
 p_key text,p_hash text,p_version text,p_consent uuid,p_charge bigint,p_limit bigint,p_expires timestamptz,p_body text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.isv_sms_assignments; used bigint; consent_id uuid;
begin
 select * into strict a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active;
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||a.business_id||':'||p_phone,0));
 perform pg_advisory_xact_lock(hashtextextended('service-replies:'||p_owner,0));
 select * into strict a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active for share;
 if a.approved_purpose<>'service' or a.registration_kind<>'a2p_10dlc' or not a.messaging_enabled
   or coalesce(p_charge,0)<=0 or coalesce(p_limit,0)<p_charge or p_expires is null or p_expires<=clock_timestamp()
   or coalesce(length(p_body),0) not between 1 and 160
   or not exists(select 1 from public.isv_sending_businesses where owner_id=p_owner and id=a.business_id
     and setup_version=p_version and verified_at is not null for share)
   or exists(select 1 from public.communication_suppressions where owner_id=p_owner and phone=p_phone and channel='sms')
   then return false; end if;
 select id into consent_id from public.isv_sms_consent where owner_id=p_owner and business_id=a.business_id
   and contact_id=p_contact and phone=p_phone and purpose='service' and campaign_sid=a.campaign_sid
   order by captured_at desc,created_at desc limit 1;
 if consent_id is null or consent_id is distinct from p_consent or not exists(select 1 from public.isv_sms_consent
   where id=consent_id and source='handset_service_v1' and disclosure_version='service-v1:'||p_version and status='granted')
   then return false; end if;
 select coalesce(sum(service_charge_micros),0) into used from public.isv_sms_dispatches
   where owner_id=p_owner and created_at>=date_trunc('month',now(),'UTC');
 if used+p_charge>p_limit then return false; end if;
 if not public.isv_claim_sms(p_owner,a.id,p_contact,p_phone,p_key,p_hash,'service') then return false; end if;
 update public.isv_sms_dispatches set service_charge_micros=p_charge,service_body=p_body
   where owner_id=p_owner and operation_key=p_key;
 insert into public.engagement_events(owner_id,contact_id,event_type,channel,metadata)
  values(p_owner,p_contact,'queued','sms',jsonb_build_object('operation',p_key,'scope','service'));
 return true;
end $$;
revoke all on function public.isv_claim_service_reply(text,uuid,uuid,text,text,text,text,uuid,bigint,bigint,timestamptz,text) from public,anon,authenticated;
grant execute on function public.isv_claim_service_reply(text,uuid,uuid,text,text,text,text,uuid,bigint,bigint,timestamptz,text) to service_role;
-- Provider-only opt-out: tie it to a known dispatch, never manufacture a contact reply.
create function public.isv_hold_unsubscribed(p_owner text,p_assignment uuid,p_key text,p_sid text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare d public.isv_sms_dispatches; a public.isv_sms_assignments;
begin
 select * into strict a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active;
 select * into d from public.isv_sms_dispatches where owner_id=p_owner and assignment_id=a.id and
  ((p_key is not null and p_sid is null and operation_key=p_key) or
   (p_key is null and p_sid is not null and provider_sid=p_sid));
 if not found then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||a.business_id||':'||d.phone,0));
 if exists(select 1 from public.isv_sms_audit where owner_id=p_owner and assignment_id=a.id
    and event='PROVIDER_OPT_OUT' and reference=d.operation_key) then return true; end if;
 insert into public.isv_sms_audit(owner_id,assignment_id,event,reference)
 values(p_owner,a.id,'PROVIDER_OPT_OUT',d.operation_key);
 insert into public.isv_sms_suppressions(owner_id,business_id,phone,source_message_sid)
 values(p_owner,a.business_id,d.phone,'21610:'||d.operation_key) on conflict do nothing;
 update public.isv_sms_dispatches set state='canceled',updated_at=now() where owner_id=p_owner and assignment_id=a.id and phone=d.phone and state='reserved';
 return true;
end $$;
revoke all on function public.isv_hold_unsubscribed(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.isv_hold_unsubscribed(text,uuid,text,text) to service_role;
create function public.isv_service_usage(p_owner text)
returns bigint language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
 select coalesce(sum(service_charge_micros),0)::bigint from public.isv_sms_dispatches
  where owner_id=p_owner and created_at>=date_trunc('month',now(),'UTC')
$$;
revoke all on function public.isv_service_usage(text) from public,anon,authenticated;
grant execute on function public.isv_service_usage(text) to service_role;
commit;
