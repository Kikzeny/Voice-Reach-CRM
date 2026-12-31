-- Isolated QA only: run in one transaction after the candidate SQL; always ROLLBACK.
-- Never run this synthetic delivery fixture against Production.
do $$
declare
  o text:='synthetic-annual-goals-'||gen_random_uuid()::text;
  b text:='synthetic-other-'||gen_random_uuid()::text;
  c uuid; c2 uuid; a uuid; r uuid; m uuid; res text;
begin
  insert into public.contacts(owner_id,first_name,phone,email) values(o,'Synthetic','+12025550101','fixture@example.invalid') returning id into c;
  insert into public.contacts(owner_id,first_name,phone,email) values(b,'Synthetic Other','+12025550102','other@example.invalid') returning id into c2;
  insert into public.campaigns(owner_id,name,script_id,provider,status,live_launched)
    values(o,'Synthetic annual goals','fixture','resend','sent',true) returning id into a;
  insert into public.campaign_recipients(owner_id,campaign_id,contact_id,eligibility_status,delivery_status)
    values(o,a,c,'eligible','sent') returning id into r;
  if public.record_annual_goals_candidate(b,a,r,c,array['buy'])<>'unavailable' then raise exception 'cross owner accepted'; end if;
  if public.record_annual_goals_candidate(o,a,r,c2,array['buy'])<>'unavailable' then raise exception 'cross contact accepted'; end if;
  if public.record_annual_goals_candidate(o,a,r,c,array['fake'])<>'invalid' then raise exception 'bad selection accepted'; end if;
  if public.record_annual_goals_candidate(o,a,r,c,array['buy'])<>'unavailable' then raise exception 'no delivery accepted'; end if;
  insert into public.outbound_messages(owner_id,logical_key,provider,channel,campaign_id,contact_id,recipient_id,provider_message_id,submission_status)
    values(o,'synthetic-'||r,'resend','email',a::text,c,r::text,'fixture-'||r,'accepted') returning id into m;
  if public.record_annual_goals_candidate(o,a,r,c,array['buy'])<>'unavailable' then raise exception 'pending webhook accepted'; end if;
  insert into public.outbound_delivery_events(owner_id,message_id,provider,event_key,event_type,source) values(o,m,'resend','fixture-'||r,'delivered','webhook');
  update public.contacts set dnc=true where id=c;
  if public.record_annual_goals_candidate(o,a,r,c,array['buy'])<>'unavailable' then raise exception 'DNC accepted'; end if;
  update public.contacts set dnc=false where id=c;
  res:=public.record_annual_goals_candidate(o,a,r,c,array['buy','valuation','buy']);
  if res<>'saved' then raise exception 'valid submission unexpectedly blocked: %',res; end if;
  if public.record_annual_goals_candidate(o,a,r,c,array['valuation','buy'])<>'already_saved' then raise exception 'retry not idempotent'; end if;
  if public.record_annual_goals_candidate(o,a,r,c,array['sell'])<>'already_submitted' then raise exception 'replay changed response'; end if;
  if (select count(*) from public.contact_tasks where owner_id=o and contact_id=c)<>2 then raise exception 'incorrect task count'; end if;
  if (select count(*) from public.audit_logs where owner_id=o and action='ANNUAL_GOALS_SUBMITTED')<>1 then raise exception 'duplicate receipt'; end if;
  if (select count(*) from public.contact_tasks where owner_id=b)<>0 then raise exception 'other tenant mutated'; end if;
  if exists(select 1 from public.consent_records where owner_id=o and contact_id=c) then raise exception 'consent changed'; end if;
  insert into public.outbound_delivery_events(owner_id,message_id,provider,event_key,event_type,source) values(o,m,'resend','fixture-optout-'||r,'opt_out','webhook');
  if public.record_annual_goals_candidate(o,a,r,c,array['buy','valuation'])<>'unavailable' then raise exception 'provider opt-out not enforced'; end if;
end $$;
