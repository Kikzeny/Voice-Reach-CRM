-- Isolated QA rehearsal only. This does not install an exposed RPC, activate a campaign,
-- or contact any provider. Uses only fictional records; rollback is mandatory.
-- Known blocker: communication_suppressions currently allows SMS only. The email
-- predicate alone is not production email suppression. Require a real, provider-backed
-- channel-specific suppression source and sender eligibility before release.
-- Never run this fixture in Production.
begin;
create or replace function pg_temp.record_annual_goal_selection(p_owner text,p_campaign uuid,p_recipient uuid,p_contact uuid,p_goals text[])
returns text language plpgsql security invoker set search_path=public,pg_temp as $fn$
declare selected text[]; prior text[]; item text; title text; email_addr text; phone_addr text;
begin
 if p_owner is null or length(p_owner) not between 1 and 128 or p_campaign is null or p_recipient is null or p_contact is null
 or p_goals is null or cardinality(p_goals) not between 1 and 6 or exists(select 1 from unnest(p_goals) g where g is null or g not in ('buy','sell','valuation','investment','rent_relocate','market_updates')) then return 'invalid'; end if;
 select array_agg(g order by pos) into selected from unnest(array['buy','sell','valuation','investment','rent_relocate','market_updates']) with ordinality x(g,pos) where g=any(p_goals);
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||p_recipient::text||':annual-goals-v1',731));
 select c.email,c.phone into email_addr,phone_addr from contacts c join campaign_recipients r on r.contact_id=c.id and r.owner_id=c.owner_id
 join campaigns ca on ca.id=r.campaign_id and ca.owner_id=r.owner_id
 where c.id=p_contact and c.owner_id=p_owner and r.id=p_recipient and r.campaign_id=p_campaign and ca.live_launched=true and ca.provider is distinct from 'mock'
 and r.eligibility_status='eligible' and not coalesce(c.dnc,false) and not coalesce(c.opt_out_requested,false)
 and nullif(trim(c.email),'') is not null for update of c,r,ca;
 if not found then return 'unavailable'; end if;
 if exists(select 1 from communication_suppressions s where s.owner_id=p_owner and lower(trim(s.channel)) in ('email','all') and lower(trim(s.phone)) in (lower(trim(email_addr)),lower(trim(phone_addr)))) then return 'unavailable'; end if;
 if not exists(select 1 from outbound_messages o where o.owner_id=p_owner and o.campaign_id=p_campaign::text and o.recipient_id=p_recipient::text and o.contact_id=p_contact and o.channel='email' and o.provider<>'mock' and o.submission_status='accepted' and nullif(trim(o.provider_message_id),'') is not null) then return 'unavailable'; end if;
 select array(select jsonb_array_elements_text(a.metadata->'goals')) into prior from audit_logs a where a.owner_id=p_owner and a.action='ANNUAL_GOALS_SUBMITTED' and a.entity_type='campaign_recipient' and a.entity_id=p_recipient and a.metadata->>'campaign_id'=p_campaign::text and a.metadata->>'contact_id'=p_contact::text limit 1;
 if found then return case when prior=selected then 'already_saved' else 'already_submitted' end; end if;
 foreach item in array selected loop
 title:=case item when 'buy' then 'Discuss buyer needs, timeline and property search' when 'sell' then 'Discuss selling timeline and prepare listing consultation' when 'valuation' then 'Confirm property address and prepare complimentary valuation' when 'investment' then 'Discuss investment property criteria and timeline' when 'rent_relocate' then 'Discuss rental or relocation requirements' when 'market_updates' then 'Review requested market updates and existing email eligibility' end;
 insert into contact_tasks(owner_id,contact_id,title,notes,recurrence) values(p_owner,p_contact,title,'Client-selected goal; review before any outreach.','none');
 end loop;
 insert into contact_notes(owner_id,contact_id,kind,title,body) values(p_owner,p_contact,'goal','Annual real estate goals',array_to_string(selected,', '));
 insert into audit_logs(owner_id,action,entity_type,entity_id,metadata) values(p_owner,'ANNUAL_GOALS_SUBMITTED','campaign_recipient',p_recipient,jsonb_build_object('campaign_id',p_campaign,'contact_id',p_contact,'goals',to_jsonb(selected),'outbound_authorized',false));
 return 'saved';
end $fn$;
do $test$
declare a text:='synthetic-annual-goals-'||gen_random_uuid(); b text:='synthetic-other-'||gen_random_uuid(); c uuid:=gen_random_uuid(); ca uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); outcome text;
begin
 insert into contacts(id,owner_id,first_name,phone,email) values(c,a,'QA Synthetic','+15555550123','annual-goals@example.invalid');
 insert into campaigns(id,owner_id,name,script_id,provider,status,live_launched) values(ca,a,'QA synthetic annual goals','qa-only','resend','sent',true);
 insert into campaign_recipients(id,owner_id,campaign_id,contact_id,eligibility_status) values(r,a,ca,c,'eligible');
 outcome:=pg_temp.record_annual_goal_selection(a,ca,r,c,array['buy']); if outcome<>'unavailable' then raise exception 'no accepted receipt failed'; end if;
 insert into outbound_messages(owner_id,logical_key,provider,channel,campaign_id,contact_id,recipient_id,provider_message_id,submission_status) values(a,'synthetic-goals:'||r,'resend','email',ca::text,c,r::text,'synthetic-only','accepted');
 outcome:=pg_temp.record_annual_goal_selection(b,ca,r,c,array['buy']); if outcome<>'unavailable' then raise exception 'cross tenant failed'; end if;
 update contacts set opt_out_requested=true where id=c;
 outcome:=pg_temp.record_annual_goal_selection(a,ca,r,c,array['buy']); if outcome<>'unavailable' then raise exception 'optout failed'; end if;
 update contacts set opt_out_requested=false where id=c;
 outcome:=pg_temp.record_annual_goal_selection(a,ca,r,c,array['bogus']); if outcome<>'invalid' then raise exception 'validation failed'; end if;
 outcome:=pg_temp.record_annual_goal_selection(a,ca,r,c,array['valuation','buy']); if outcome<>'saved' then raise exception 'save failed: %',outcome; end if;
 outcome:=pg_temp.record_annual_goal_selection(a,ca,r,c,array['buy','valuation']); if outcome<>'already_saved' then raise exception 'replay failed'; end if;
 outcome:=pg_temp.record_annual_goal_selection(a,ca,r,c,array['sell']); if outcome<>'already_submitted' then raise exception 'different replay failed'; end if;
 if (select count(*) from contact_tasks where owner_id=a and contact_id=c)<>2 or (select count(*) from contact_notes where owner_id=a and contact_id=c)<>1 or (select count(*) from audit_logs where owner_id=a and entity_id=r and action='ANNUAL_GOALS_SUBMITTED')<>1 then raise exception 'atomic receipt/task counts failed'; end if;
 if (select count(*) from outbound_messages where owner_id=a)<>1 then raise exception 'outbound mutation'; end if;
end $test$;
select 'synthetic transactional follow-up: no receipt, tenant, opt-out, input validation, save, identical replay, changed replay and counts passed' as result;
rollback;