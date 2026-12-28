-- Scoped one-time authorization only. No sender or budget activation.
begin;
create or replace function public.customer_care_sms_reserve(
 p_owner text,p_assignment uuid,p_contact uuid,p_phone text,p_key text,p_hash text,
 p_body text,p_segments int,p_account text,p_phone_sid text,p_service text
) returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare proof_at timestamptz; a public.isv_sms_assignments; policy public.customer_care_sms_policy;
 consent public.isv_sms_consent; month_start timestamptz; spent bigint; amount bigint;
begin
 if p_owner is distinct from 'user_3K3RSKGuUrGj35waMWovWke7S9K'
  or p_phone is null or p_phone !~ '^\+1[0-9]{10}$' or p_key is null or p_key !~ '^care:[a-f0-9]{64}$'
  or p_segments is null or p_segments not between 1 and 3 then return false; end if;
 select * into a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active;
 if not found then return false; end if;
 -- Match the inbound STOP lock. The workspace lock serializes all spending.
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||a.business_id||':'||p_phone,0));
 perform pg_advisory_xact_lock(hashtextextended('customer-care-budget:'||p_owner,0));
 select * into a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active for share;
 if not found or a.from_number is distinct from '+18339977884' or a.registration_kind is distinct from 'toll_free'
  or a.approved_purpose is distinct from 'service' or not a.messaging_enabled or a.registration_status <> 'approved'
  or a.verification_source not in ('twilio_api','twilio_console_review') or not a.number_associated or a.verified_at is null
  or a.verified_at not between now()-interval '24 hours' and now()
  or a.phone_sid is distinct from 'PN38f7779bb9d566b26a53380074699028'
  or a.messaging_service_sid is not null
  or a.account_sid is distinct from p_account or a.phone_sid is distinct from p_phone_sid
  or a.messaging_service_sid is distinct from p_service then return false; end if;
 select * into policy from public.customer_care_sms_policy where owner_id=p_owner and assignment_id=a.id;
 month_start := date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
 if not found or not policy.enabled or policy.expires_at<=now()
  or policy.opening_month<>(month_start at time zone 'UTC')::date
  or policy.account_sid is distinct from a.account_sid or policy.phone_sid is distinct from a.phone_sid
  or policy.service_sid is distinct from a.messaging_service_sid then return false; end if;
 if policy.test_only and (policy.test_contact_id is distinct from p_contact or policy.test_operation_key is distinct from p_key or policy.test_payload_hash is distinct from p_hash or policy.test_total_micros is null) then return false;end if;
 if not exists(select 1 from public.isv_sending_businesses where owner_id=p_owner and id=a.business_id and verified_at is not null and upper(regexp_replace(trim(legal_name),'[[:space:]]+',' ','g'))='KIKZENY CARTAGENA LLC')
  or not exists(select 1 from public.contacts where id=p_contact and owner_id=p_owner
    and (case when length(regexp_replace(phone,'[^0-9]','','g'))=10 then '1'||regexp_replace(phone,'[^0-9]','','g') else regexp_replace(phone,'[^0-9]','','g') end)=substring(p_phone from 2)
    and not coalesce(dnc,false) and not coalesce(opt_out_requested,false))
  or exists(select 1 from public.audit_logs where owner_id='system:twilio-unattributed' and action='TWILIO_SHARED_REPLY_HOLD' and metadata->>'from'='+18339977884' and metadata->>'to'=p_phone)
  or exists(select 1 from public.isv_sms_suppressions where owner_id=p_owner and business_id=a.business_id and phone=p_phone)
  or exists(select 1 from public.communication_suppressions where owner_id=p_owner and phone=p_phone and channel='sms') then return false; end if;
 select * into consent from public.isv_sms_consent
  where owner_id=p_owner and business_id=a.business_id and contact_id=p_contact and phone=p_phone
    and tollfree_verification_sid=a.tollfree_verification_sid and purpose='service'
  order by captured_at desc,created_at desc limit 1;
 if policy.evidence_reference like 'owner-test:%' then
  -- The one-use record is never a general service or marketing grant.
  if policy.test_only is not true or p_segments<>1 or p_hash is null
    or policy.test_total_micros is distinct from 5000000 or policy.cents_cap<>500
    or policy.expires_at>now()+interval '15 minutes'
    or policy.evidence_reference is distinct from 'owner-test:'||p_hash
    or p_body is distinct from 'KikRealty: Thanks for your home-search inquiry! I''d be happy to help you explore your options. Reply STOP to opt out or HELP for help.'
    or consent.status='revoked' then return false;end if;
  select created_at into proof_at from public.audit_logs
   where owner_id=p_owner and entity_id=p_contact and entity_type='customer_care_consent'
    and action='OWNER_SINGLE_SMS_AUTHORIZED' and metadata->>'scope'='one_internal_home_search'
    and metadata->>'verification'=a.tollfree_verification_sid and metadata->>'phone'=p_phone
    and metadata->>'operation'=p_key and metadata->>'payload'=p_hash
    and metadata->>'body'=p_body and metadata->>'method'='written'
    and metadata->>'marketing'='false' and metadata->>'recurring'='false'
    and created_at between now()-interval '15 minutes' and now();
  if not found then return false;end if;
 else
 if not found or consent.status <> 'granted' or consent.captured_at > now()
  or length(trim(consent.proof_reference))=0 or length(trim(consent.disclosure_version))=0
  or consent.source is distinct from 'verified_customer_care_confirmation' then return false; end if;
 proof_at:=consent.captured_at;
 end if;
 if exists(select 1 from public.audit_logs where owner_id=p_owner and action in ('OWNER_SMS_CONSENT_REVIEWED','CUSTOMER_CARE_CONSENT_REVIEWED')
    and metadata->>'phone'=p_phone and metadata->>'decision' in ('reject','revoke')
    and created_at>=proof_at) then return false; end if;
 if exists(select 1 from public.isv_sms_dispatches d where d.owner_id=p_owner and d.assignment_id=a.id
   and d.phone=p_phone and d.state in ('dispatching','unknown')) then return false; end if;
 select coalesce(sum(m.reserved_micros),0) into spent from public.customer_care_sms_messages m
  join public.isv_sms_dispatches d using(owner_id,operation_key)
  where m.owner_id=p_owner and (m.created_at>=month_start or d.state in ('dispatching','unknown'));
 amount := case when policy.test_only then policy.test_total_micros else policy.segment_micros::bigint*p_segments end;
 if amount<policy.segment_micros::bigint*p_segments then return false;end if;
 if policy.opening_micros+spent+amount>policy.cents_cap::bigint*10000 then return false; end if;
 insert into public.isv_sms_dispatches(owner_id,operation_key,assignment_id,contact_id,phone,payload_hash,state)
 values(p_owner,p_key,a.id,p_contact,p_phone,p_hash,'dispatching') on conflict do nothing;
 if not found then return false; end if;
 insert into public.customer_care_sms_messages(owner_id,operation_key,body,reserved_micros)
 values(p_owner,p_key,p_body,amount);
 insert into public.isv_sms_audit(owner_id,assignment_id,event,reference) values(p_owner,a.id,'CUSTOMER_CARE_RESERVED',p_key);
 return true;
end $$;
revoke all on function public.customer_care_sms_reserve(text,uuid,uuid,text,text,text,text,int,text,text,text) from public,anon,authenticated;
grant execute on function public.customer_care_sms_reserve(text,uuid,uuid,text,text,text,text,int,text,text,text) to service_role;
commit;
