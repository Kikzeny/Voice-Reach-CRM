-- APPROVAL ONLY. No provider resource or subscription is created. No existing data overwritten.
begin;
do $$
begin
 if exists(select 1 from public.isv_sending_businesses where owner_id='user_3K3RSKGuUrGj35waMWovWke7S9K') then raise exception 'STOP: reconcile existing owner business, do not duplicate';end if;
 insert into public.isv_sending_businesses(owner_id,legal_name,website,responsible_party,authorization_reference,verified_at,setup_version,review_status)
 values('user_3K3RSKGuUrGj35waMWovWke7S9K','Kikzeny Cartagena LLC','https://www.kikrealty.com','agent','Owner-approved Work Console evidence: docs/sms-customer-care/verified-work-evidence.json',now(),'customer-care-833-v1','submitted');
end $$;
commit;
