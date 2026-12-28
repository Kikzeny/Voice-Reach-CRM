-- Synthetic owner toll-free regression. Run ONLY via guarded loopback postgres-concurrency.cjs.
begin;
insert into public.contacts(id,owner_id,phone) values('88000000-0000-4000-8000-000000000003','user_3K3RSKGuUrGj35waMWovWke7S9K','+14075550193');
insert into public.isv_sending_businesses(id,owner_id,legal_name,website,responsible_party,verified_at) values('88000000-0000-4000-8000-000000000001','user_3K3RSKGuUrGj35waMWovWke7S9K','SYNTHETIC TF REHEARSAL ONLY','https://example.test','agent',now());
insert into public.isv_provider_credentials(owner_id,account_sid,envelope) values('user_3K3RSKGuUrGj35waMWovWke7S9K','AC88888888888888888888888888888888','{"version":1,"keyId":"synthetic","iv":"synthetic","tag":"synthetic","ciphertext":"not-a-credential"}');
insert into public.isv_sms_assignments(id,owner_id,business_id,account_sid,phone_sid,from_number,approved_purpose,registration_kind,tollfree_verification_sid,registration_status,number_associated,verified_at,provider_evidence_reference,messaging_enabled,verification_source)
values('88000000-0000-4000-8000-000000000002','user_3K3RSKGuUrGj35waMWovWke7S9K','88000000-0000-4000-8000-000000000001','AC88888888888888888888888888888888','PN88888888888888888888888888888888','+18339977884','service','toll_free','HH778d7e5e2b869c6212035c6ac543808c','approved',true,now(),'SYNTHETIC NO PROVIDER',true,'twilio_api');
insert into public.isv_sms_consent(owner_id,business_id,contact_id,campaign_sid,tollfree_verification_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at)
values('user_3K3RSKGuUrGj35waMWovWke7S9K','88000000-0000-4000-8000-000000000001','88000000-0000-4000-8000-000000000003',null,'HH778d7e5e2b869c6212035c6ac543808c','+14075550193','service','granted','synthetic','synthetic','synthetic',now());
set local role service_role;
do $test$
declare o text='user_3K3RSKGuUrGj35waMWovWke7S9K'; a uuid='88000000-0000-4000-8000-000000000002'; c uuid='88000000-0000-4000-8000-000000000003'; p text='+14075550193';
begin
 if public.isv_claim_sms(o,a,c,p,'tf-generic','hash') then raise exception 'generic toll-free bypass'; end if;
 if public.isv_claim_sms_purpose(o,a,c,p,'tf-marketing','hash','marketing') then raise exception 'marketing bypass'; end if;
 if not public.isv_claim_sms_purpose(o,a,c,p,'tf-once','hash','service') then raise exception 'legitimate HH service denied'; end if;
 if public.isv_claim_sms_purpose(o,a,c,p,'tf-once','hash','service') then raise exception 'duplicate bypass'; end if;
 if public.isv_claim_sms_purpose('foreign',a,c,p,'tf-foreign','hash','service') then raise exception 'tenant bypass'; end if;
 perform public.isv_receive_sms(o,a,'SM88888888888888888888888888888888','tf-stop',p,'STOP','stop',c);
 if public.isv_claim_sms_purpose(o,a,c,p,'tf-stop','hash','service') then raise exception 'STOP bypass'; end if;
 perform public.isv_receive_sms(o,a,'SM89898989898989898989898989898989','tf-start',p,'START','reply',c);
 if public.isv_claim_sms_purpose(o,a,c,p,'tf-start','hash','service') then raise exception 'START bypass'; end if;
 begin
  insert into public.isv_sms_consent(owner_id,business_id,contact_id,campaign_sid,phone,purpose,status,source,disclosure_version,proof_reference,captured_at)
  values(o,'88000000-0000-4000-8000-000000000001',c,null,p,'service','granted','synthetic','synthetic','synthetic',now());
  raise exception 'NULL consent reference bypass';
 exception when check_violation then null; end;
end $test$;
reset role;
select 'PASS' as result,
 has_table_privilege('service_role','public.isv_sms_consent','UPDATE') as consent_update,
 has_table_privilege('service_role','public.isv_sms_consent','DELETE') as consent_delete,
 has_function_privilege('anon','public.isv_claim_sms_purpose(text,uuid,uuid,text,text,text,text)','EXECUTE') as client_execute;
rollback;
