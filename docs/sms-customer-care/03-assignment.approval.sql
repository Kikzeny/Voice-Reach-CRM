-- APPROVAL ONLY. Requires the separately approved private installCredential step FIRST.
-- Provider facts are owner-observed Console evidence, NOT claimed API retrieval.
-- Conservative freshness anchor is start of supplied evidence day, not an invented exact observation.
begin;
do $$
declare business uuid;approved_account text=current_setting('myari.customer_care_account_sid',true);
begin
 if approved_account is null or approved_account!~'^AC[0-9a-fA-F]{32}$' then raise exception 'STOP: exact approved private account parameter required';end if;
 if now()>=timestamptz '2026-12-12 00:00:00+00' then raise exception 'STOP: sender freshness evidence requires review before binding';end if;
 select id into business from public.isv_sending_businesses where owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K' and legal_name='Kikzeny Cartagena LLC' and verified_at is not null;
 if business is null then raise exception 'Verified owner business required';end if;
 if not exists(select 1 from public.isv_provider_credentials where owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K' and account_sid=approved_account) then raise exception 'Approved private credential binding required';end if;
 if exists(select 1 from public.isv_sms_assignments where owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K' and active) then raise exception 'STOP: reconcile active sender, never silently replace';end if;
 insert into public.isv_sms_assignments(owner_id,business_id,account_sid,phone_sid,from_number,brand_sid,campaign_sid,messaging_service_sid,approved_purpose,registration_kind,tollfree_verification_sid,registration_status,number_associated,verification_source,verified_at,provider_evidence_reference,messaging_enabled,active)
 values('user_3K3RSKGuUrGj35waMWovWke7S9K',business,approved_account,'PN38f7779bb9d566b26a53380074699028','+18339977884',null,null,null,'service','toll_free','HH778d7e5e2b869c6212035c6ac543808c','approved',true,'twilio_console_review',timestamptz '2026-12-11 00:00:00+00','Owner-supplied Work Console findings dated 2026-12-11; conservative day-level freshness anchor',false,true);
end $$;
commit;
