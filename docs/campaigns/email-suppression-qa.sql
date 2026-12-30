-- QA-only assertions. Run with both candidate files in one rolled-back transaction only.
do $$
begin
  if has_table_privilege('anon','public.email_suppressions','SELECT')
    or has_table_privilege('authenticated','public.email_suppressions','INSERT')
    or has_function_privilege('anon','public.email_address_blocked_candidate(text,text)','EXECUTE')
    or has_function_privilege('authenticated','public.record_email_suppression_candidate(text,uuid,text,text)','EXECUTE')
    or not has_function_privilege('service_role','public.email_address_blocked_candidate(text,text)','EXECUTE')
    or not has_table_privilege('service_role','public.email_suppressions','INSERT')
    or not (select relrowsecurity from pg_class where oid='public.email_suppressions'::regclass)
  then raise exception 'suppression ACL/RLS failure'; end if;
end $$;
set local role service_role;
do $$
declare
 o text:='synthetic-email-scope-a-'||gen_random_uuid()::text;
 other_owner text:='synthetic-email-scope-b-'||gen_random_uuid()::text;
 c uuid:=gen_random_uuid(); duplicate_c uuid:=gen_random_uuid(); foreign_c uuid:=gen_random_uuid();
 campaign uuid:=gen_random_uuid(); recipient uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
 historical uuid:=gen_random_uuid(); key text:=gen_random_uuid()::text;
begin
 insert into public.contacts(id,owner_id,first_name,phone,email,dnc,opt_out_requested)
 values(c,o,'Synthetic QA','+15550101001','same@example.test',false,false),
       (duplicate_c,o,'Synthetic duplicate','+15550101002',' SAME@example.test ',false,false),
       (foreign_c,other_owner,'Synthetic foreign','+15550101003','same@example.test',false,false);
 if public.email_address_blocked_candidate(o,'same@example.test') then raise exception 'clean address falsely suppressed'; end if;
 if not public.email_address_blocked_candidate(o,'a@example.test,b@example.test') then raise exception 'malformed address allowed'; end if;
 update public.contacts set dnc=true where id=duplicate_c and owner_id=o;
 if not public.email_address_blocked_candidate(o,'same@example.test') or public.email_address_blocked_candidate(other_owner,'same@example.test')
 then raise exception 'same-owner DNC or foreign isolation failed'; end if;
 update public.contacts set dnc=false where id=duplicate_c and owner_id=o;
 insert into public.consent_records(owner_id,contact_id,status) values(o,duplicate_c,'No');
 if not public.email_address_blocked_candidate(o,'same@example.test') then raise exception 'duplicate negative consent missed'; end if;
 delete from public.consent_records where owner_id=o and contact_id=duplicate_c;
 insert into public.campaigns(id,owner_id,name,script_id,provider,status,live_launched)
 values(campaign,o,'Synthetic email QA','synthetic','resend','sent',true);
 insert into public.campaign_recipients(id,owner_id,campaign_id,contact_id,eligibility_status,delivery_status)
 values(recipient,o,campaign,c,'eligible','delivered');
 insert into public.outbound_messages(id,owner_id,logical_key,provider,channel,campaign_id,contact_id,recipient_id,provider_message_id,submission_status,email_destination)
 values(m,o,key,'resend','email',campaign::text,c,recipient::text,'synthetic-'||key,'accepted','same@example.test'),
       (historical,o,key||'-legacy','resend','email',campaign::text,c,gen_random_uuid()::text,'synthetic-legacy-'||key,'accepted',null);
 insert into public.outbound_delivery_events(owner_id,message_id,provider,event_key,event_type,source)
 values(o,m,'resend',key||'-delivered','delivered','webhook'),
       (o,historical,'resend',key||'-legacy-complaint','opt_out','webhook');
 if public.record_email_suppression_candidate(o,historical,'same@example.test','opt_out') then raise exception 'legacy missing destination inferred'; end if;
 if public.record_email_suppression_candidate(o,m,'same@example.test','opt_out') then raise exception 'unsigned/missing event suppressed'; end if;
 update public.contacts set email='changed@example.test' where owner_id=o and id=c;
 if public.record_annual_goals_candidate(o,campaign,recipient,c,array['buy']) <> 'unavailable' then raise exception 'changed address reused old delivery'; end if;
 update public.contacts set email='same@example.test' where owner_id=o and id=c;
 if public.record_annual_goals_candidate(o,campaign,recipient,c,array['buy','valuation']) <> 'saved' then raise exception 'clean matched goals failed'; end if;
 if public.record_annual_goals_candidate(o,campaign,recipient,c,array['valuation','buy']) <> 'already_saved' then raise exception 'replay failed'; end if;
 if (select count(*) from public.contact_tasks where owner_id=o and contact_id=c) <> 2 then raise exception 'duplicate tasks'; end if;
 insert into public.outbound_delivery_events(owner_id,message_id,provider,event_key,event_type,source)
 values(o,m,'resend',key||'-complaint','opt_out','webhook');
 if public.record_email_suppression_candidate(other_owner,m,'same@example.test','opt_out')
   or public.record_email_suppression_candidate(o,m,'changed@example.test','opt_out')
 then raise exception 'wrong tenant or destination suppressed'; end if;
 if not public.record_email_suppression_candidate(o,m,' SAME@EXAMPLE.TEST ','opt_out')
   or not public.record_email_suppression_candidate(o,m,'same@example.test','opt_out')
 then raise exception 'verified complaint/replay rejected'; end if;
 if (select count(*) from public.email_suppressions where owner_id=o) <> 1
   or not public.email_address_blocked_candidate(o,'same@example.test')
   or public.email_address_blocked_candidate(other_owner,'same@example.test')
   or public.email_address_blocked_candidate(o,'changed@example.test')
 then raise exception 'normalized scope/replay isolation problem'; end if;
 if exists(select 1 from public.contacts where owner_id=o and (dnc or opt_out_requested))
 then raise exception 'email-only suppression changed general flags'; end if;
 if public.record_annual_goals_candidate(o,campaign,recipient,c,array['buy','valuation']) <> 'unavailable'
 then raise exception 'suppressed goal accepted'; end if;
 insert into public.email_suppressions(owner_id,email_address,reason) values(o,'explicit@example.test','unsubscribe');
 if not public.email_address_blocked_candidate(o,'EXPLICIT@example.test')
   or public.email_address_blocked_candidate(other_owner,'explicit@example.test') then raise exception 'explicit unsubscribe failed'; end if;
end $$;
reset role;
select 'PASS: service-only address guard, duplicate/tenant isolation, exact delivery binding, complaint replay, explicit unsubscribe, 2 goal tasks, no global consent mutation' as result;
