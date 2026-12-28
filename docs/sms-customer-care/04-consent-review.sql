-- Existing 833 installations only. No grants of SMS consent or changes to routing.
begin;
create or replace function public.customer_care_consent_review(p_owner text,p_contact uuid,p_receipt uuid,p_decision text,p_reference text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.isv_sms_assignments;e public.audit_logs;existing jsonb;event_id uuid;status_value text;
begin
 if p_owner is distinct from 'user_3K3RSKGuUrGj35waMWovWke7S9K' or p_decision not in ('approve','reject','revoke') or p_decision is null or length(trim(coalesce(p_reference,'')))<8 then raise exception 'CARE_REVIEW_INVALID';end if;
 select * into a from public.isv_sms_assignments where owner_id=p_owner and from_number='+18339977884' and active;
 if not found or a.phone_sid is distinct from 'PN38f7779bb9d566b26a53380074699028' or a.messaging_service_sid is not null or a.tollfree_verification_sid is distinct from 'HH778d7e5e2b869c6212035c6ac543808c' then raise exception 'CARE_SENDER_MISMATCH';end if;
 if a.registration_status<>'approved' or a.verification_source not in ('twilio_api','twilio_console_review') or not exists(select 1 from public.isv_sending_businesses where owner_id=p_owner and id=a.business_id and verified_at is not null and upper(regexp_replace(trim(legal_name),'[[:space:]]+',' ','g'))='KIKZENY CARTAGENA LLC') then raise exception 'CARE_BUSINESS_UNVERIFIED';end if;
 select * into e from public.audit_logs where owner_id=p_owner and id=p_receipt and entity_id=p_contact and entity_type='customer_care_consent' and action='CUSTOMER_CARE_EVIDENCE_RECORDED';
 if not found then raise exception 'CARE_EVIDENCE_MISSING';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||a.business_id||':'||(e.metadata->>'phone'),0));
 if not exists(select 1 from public.contacts where owner_id=p_owner and id=p_contact) then raise exception 'CARE_CONTACT_CHANGED';end if;
 if p_decision='approve' and not exists(select 1 from public.contacts where owner_id=p_owner and id=p_contact and (case when length(regexp_replace(phone,'[^0-9]','','g'))=10 then '1'||regexp_replace(phone,'[^0-9]','','g') else regexp_replace(phone,'[^0-9]','','g') end)=substring(e.metadata->>'phone' from 2)) then raise exception 'CARE_CONTACT_CHANGED';end if;
 event_id=md5('care-consent:'||p_receipt::text||':'||p_decision)::uuid;
 select metadata into existing from public.audit_logs where owner_id=p_owner and id=event_id and entity_type='customer_care_consent';
 if found then if existing->>'reference' is distinct from p_reference then raise exception 'CARE_REVIEW_CONFLICT';end if;return false;end if;
 if p_decision='approve' then
  if e.metadata->>'service' is distinct from 'true' or e.metadata->>'marketing' is distinct from 'false' or e.metadata->>'verificationSid' is distinct from a.tollfree_verification_sid
   or (e.metadata->>'capturedAt')::timestamptz>now() or coalesce(length(trim(e.metadata->>'permissionProof')),0)<8 or coalesce(length(trim(e.metadata->>'confirmationEvidence')),0)<8
   or exists(select 1 from public.contacts where owner_id=p_owner and id=p_contact and (coalesce(dnc,false) or coalesce(opt_out_requested,false)))
   or exists(select 1 from public.isv_sms_suppressions where owner_id=p_owner and business_id=a.business_id and phone=e.metadata->>'phone')
   or exists(select 1 from public.communication_suppressions where owner_id=p_owner and phone=e.metadata->>'phone' and channel='sms')
   or exists(select 1 from public.audit_logs where owner_id=p_owner and entity_type='customer_care_consent' and metadata->>'receiptId'=p_receipt::text and metadata->>'decision' in ('reject','revoke'))
   or exists(select 1 from public.isv_sms_consent where owner_id=p_owner and business_id=a.business_id and contact_id=p_contact and phone=e.metadata->>'phone' and purpose='service' and status='revoked' and captured_at>=(e.metadata->>'capturedAt')::timestamptz)
  then raise exception 'CARE_EVIDENCE_OR_SUPPRESSION_HOLD';end if;
 end if;
 insert into public.audit_logs(id,owner_id,entity_id,entity_type,action,metadata) values(event_id,p_owner,p_contact,'customer_care_consent','CUSTOMER_CARE_CONSENT_REVIEWED',jsonb_build_object('receiptId',p_receipt,'decision',p_decision,'reference',p_reference,'reviewer',p_owner,'phone',e.metadata->>'phone','service',true,'marketing',false));
 status_value=case when p_decision='approve' then 'granted' else 'revoked' end;
 insert into public.isv_sms_consent(id,owner_id,business_id,contact_id,campaign_sid,tollfree_verification_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at)
 values(event_id,p_owner,a.business_id,p_contact,null,a.tollfree_verification_sid,e.metadata->>'phone','service',status_value,'verified_customer_care_confirmation',e.metadata->>'disclosureVersion','customer-care-audit:'||event_id::text,case when p_decision='approve' then (e.metadata->>'capturedAt')::timestamptz else now() end);
 if p_decision in ('reject','revoke') then
  insert into public.isv_sms_suppressions(owner_id,business_id,phone,source_message_sid) values(p_owner,a.business_id,e.metadata->>'phone','review:'||event_id::text) on conflict do nothing;
  insert into public.communication_suppressions(owner_id,phone,channel,reason) values(p_owner,e.metadata->>'phone','sms','Customer Care permission withdrawn/rejected') on conflict do nothing;
 end if;
 return true;
end $$;
revoke all on function public.customer_care_consent_review(text,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.customer_care_consent_review(text,uuid,uuid,text,text) to service_role;
commit;
