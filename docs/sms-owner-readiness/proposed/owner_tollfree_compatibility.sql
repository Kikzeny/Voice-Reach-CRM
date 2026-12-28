-- Proposed owner-only toll-free compatibility. No Production execution authorized.
-- Existing A2P rows retain their default kind and approval requirements. No consent is promoted.
begin;
alter table public.isv_sms_assignments add column registration_kind text not null default 'a2p_10dlc';
alter table public.isv_sms_assignments add column tollfree_verification_sid text;
alter table public.isv_sms_assignments add constraint isv_registration_kind_check check (
 (registration_kind='a2p_10dlc' and tollfree_verification_sid is null) or
 (registration_kind='toll_free' and owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K' and from_number='+18339977884'
  and tollfree_verification_sid is not null and tollfree_verification_sid='HH778d7e5e2b869c6212035c6ac543808c' and approved_purpose='service' and brand_sid is null and campaign_sid is null));
alter table public.isv_sms_assignments drop constraint isv_sms_assignments_check;
alter table public.isv_sms_assignments add constraint isv_sms_assignments_check check (
 registration_status <> 'approved' or
 (verification_source='twilio_api' and verified_at is not null and provider_evidence_reference is not null and
 ((registration_kind='a2p_10dlc' and brand_sid is not null and campaign_sid is not null and messaging_service_sid is not null) or
  (registration_kind='toll_free' and phone_sid is not null))));
alter table public.isv_sms_consent add column tollfree_verification_sid text;
alter table public.isv_sms_consent alter column campaign_sid drop not null;
alter table public.isv_sms_consent add constraint isv_consent_registration_reference_check check (
 (campaign_sid is not null and tollfree_verification_sid is null) or
 (campaign_sid is null and tollfree_verification_sid is not null and tollfree_verification_sid='HH778d7e5e2b869c6212035c6ac543808c' and owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K' and purpose='service'));
create index isv_tollfree_consent_lookup on public.isv_sms_consent(owner_id,business_id,contact_id,tollfree_verification_sid,phone,captured_at desc) where tollfree_verification_sid is not null;
create function public.isv_claim_sms(p_owner text,p_assignment uuid,p_contact uuid,p_phone text,p_key text,p_hash text,p_purpose text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.isv_sms_assignments; c public.isv_sms_consent;
begin
 select * into a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active;
 if not found then return false; end if;
 if a.registration_kind='toll_free' and p_purpose is distinct from 'service' then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||a.business_id||':'||p_phone,0));
 -- Re-read after acquiring the lock; queued work never trusts a pre-STOP snapshot.
 select * into a from public.isv_sms_assignments where owner_id=p_owner and id=p_assignment and active for share;
 if not found or not a.messaging_enabled or a.registration_status <> 'approved' or a.verification_source <> 'twilio_api' or not a.number_associated or a.verified_at < now()-interval '24 hours' or a.verified_at > now() then return false; end if;
 if (a.registration_kind='toll_free' and p_purpose is distinct from 'service') or (p_purpose is not null and a.approved_purpose is distinct from p_purpose) then return false; end if;
 if not exists(select 1 from public.isv_sending_businesses where owner_id=p_owner and id=a.business_id and verified_at is not null) then return false; end if;
 if not exists(select 1 from public.contacts where id=p_contact and owner_id=p_owner and (case when length(regexp_replace(phone,'[^0-9]','','g'))=10 then '1'||regexp_replace(phone,'[^0-9]','','g') else regexp_replace(phone,'[^0-9]','','g') end)=substring(p_phone from 2) and not coalesce(dnc,false) and not coalesce(opt_out_requested,false)) then return false; end if;
 if exists(select 1 from public.isv_sms_suppressions where owner_id=p_owner and business_id=a.business_id and phone=p_phone) then return false; end if;
 select * into c from public.isv_sms_consent where owner_id=p_owner and business_id=a.business_id and contact_id=p_contact and phone=p_phone and ((a.registration_kind='a2p_10dlc' and campaign_sid=a.campaign_sid and tollfree_verification_sid is null) or (a.registration_kind='toll_free' and campaign_sid is null and tollfree_verification_sid=a.tollfree_verification_sid)) and purpose=a.approved_purpose order by captured_at desc,created_at desc limit 1;
 if not found or c.status <> 'granted' or c.captured_at > now() or length(c.proof_reference)=0 or length(c.disclosure_version)=0 or length(c.source)=0 then return false; end if;
 insert into public.isv_sms_dispatches(owner_id,operation_key,assignment_id,contact_id,phone,payload_hash,state)
 values(p_owner,p_key,p_assignment,p_contact,p_phone,p_hash,'dispatching') on conflict do nothing;
 if not found then return false; end if;
 insert into public.isv_sms_audit(owner_id,assignment_id,event,reference) values(p_owner,p_assignment,'DISPATCH_AUTHORIZED',p_key);
 return true;
end $$;
revoke all on function public.isv_claim_sms(text,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.isv_claim_sms(text,uuid,uuid,text,text,text,text) to service_role;
-- Existing callers remain compatible for A2P. Generic/unclassified calls cannot authorize toll-free.
create or replace function public.isv_claim_sms(p_owner text,p_assignment uuid,p_contact uuid,p_phone text,p_key text,p_hash text)
returns boolean language sql security invoker set search_path=public,pg_temp as $$
 select public.isv_claim_sms(p_owner,p_assignment,p_contact,p_phone,p_key,p_hash,null::text);
$$;
commit;
