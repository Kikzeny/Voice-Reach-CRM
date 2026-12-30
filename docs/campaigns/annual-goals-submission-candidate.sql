-- Review-only candidate: do not apply to Production or enable a public route.
-- Uses the existing delivery ledger, contact tasks and private audit history.
-- Call only after server-side verification of the opaque annual-goal token.
create or replace function public.record_annual_goals_candidate(
  p_owner text, p_campaign uuid, p_recipient uuid, p_contact uuid, p_goals text[]
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  v_goals text[];
  v_previous jsonb;
  v_phone text;
  v_goal text;
  v_title text;
begin
  if p_owner is null or length(p_owner) not between 1 and 128
    or p_campaign is null or p_recipient is null or p_contact is null
    or p_goals is null or cardinality(p_goals) not between 1 and 6
    or exists(select 1 from unnest(p_goals) as g where g is null or g not in
      ('buy','sell','valuation','investment','rent_relocate','market_updates',
        'commercial_space','commercial_sale','commercial_business','commercial_valuation','commercial_planning')) then return 'invalid'; end if;
  -- The service-only route derives audience from the exact campaign binding.
  -- Mixed goal families and mortgage/financing goals may never create tasks.
  if exists(select 1 from unnest(p_goals) g where g like 'commercial_%')
     and (cardinality(p_goals)>5 or exists(select 1 from unnest(p_goals) g where g not like 'commercial_%'))
     then return 'invalid'; end if;
  select array_agg(g order by g) into v_goals from (select distinct unnest(p_goals) g) canonical;
  -- This exact recipient lock serializes submissions and retries.
  perform 1 from public.campaign_recipients r where r.id=p_recipient
    and r.owner_id=p_owner and r.campaign_id=p_campaign and r.contact_id=p_contact
    and r.eligibility_status='eligible' and r.delivery_status<>'removed' for update;
  if not found then return 'unavailable'; end if;
  perform 1 from public.campaigns c where c.id=p_campaign and c.owner_id=p_owner
    and c.live_launched and c.provider<>'mock' and c.status<>'draft' for share;
  if not found then return 'unavailable'; end if;
  select c.phone into v_phone from public.contacts c where c.id=p_contact and c.owner_id=p_owner
    and not c.dnc and not c.opt_out_requested and nullif(trim(c.email),'') is not null for update;
  if not found then return 'unavailable'; end if;
  if exists(select 1 from public.communication_suppressions s where s.owner_id=p_owner
    and s.phone=v_phone and s.channel in ('email','all'))
    or exists(select 1 from public.consent_records c where c.owner_id=p_owner
      and c.contact_id=p_contact and lower(c.status)='no') then return 'unavailable'; end if;
  -- Only correlated, provider-confirmed email deliveries (not mock or pending).
  -- Reject a known negative event for any email on this exact recipient binding.
  if not exists(select 1 from public.outbound_messages m
    join public.outbound_delivery_events e on e.message_id=m.id and e.owner_id=m.owner_id and e.provider=m.provider
    where m.owner_id=p_owner and m.campaign_id=p_campaign::text and m.recipient_id=p_recipient::text
      and m.contact_id=p_contact and m.channel='email' and m.provider='resend'
      and m.submission_status='accepted' and nullif(m.provider_message_id,'') is not null
      and e.event_type='delivered' and e.source='webhook')
    or exists(select 1 from public.outbound_messages m
      join public.outbound_delivery_events e on e.message_id=m.id and e.owner_id=m.owner_id and e.provider=m.provider
      where m.owner_id=p_owner and m.campaign_id=p_campaign::text and m.recipient_id=p_recipient::text
      and m.contact_id=p_contact and m.channel='email'
      and e.event_type in ('opt_out','bounced','rejected','failed','undelivered')) then return 'unavailable'; end if;
  select a.metadata->'goals' into v_previous from public.audit_logs a
    where a.owner_id=p_owner and a.action='ANNUAL_GOALS_SUBMITTED' and a.entity_type='campaign_recipient'
    and a.entity_id=p_recipient and a.metadata->>'campaign_id'=p_campaign::text
    and a.metadata->>'contact_id'=p_contact::text limit 1;
  if found then
    if v_previous=to_jsonb(v_goals) then return 'already_saved'; end if;
    return 'already_submitted';
  end if;
  foreach v_goal in array v_goals loop
    v_title := case v_goal
      when 'buy' then 'Discuss buyer needs, timeline and property search'
      when 'sell' then 'Discuss selling timeline and prepare listing consultation'
      when 'valuation' then 'Confirm property address and prepare complimentary valuation'
      when 'investment' then 'Discuss investment property criteria and timeline'
      when 'rent_relocate' then 'Discuss rental or relocation requirements'
      when 'market_updates' then 'Review requested market updates and existing email eligibility'
      when 'commercial_space' then 'Discuss commercial purchase, lease, relocation or expansion criteria'
      when 'commercial_sale' then 'Discuss commercial property sale timeline and strategy'
      when 'commercial_business' then 'Discuss business acquisition or sale goals and appropriate representation'
      when 'commercial_valuation' then 'Confirm property details and prepare commercial market-value review (not appraisal)'
      when 'commercial_planning' then 'Discuss commercial investment criteria, lease renewal or future goals' end;
    insert into public.contact_tasks(owner_id,contact_id,title,notes)
      values(p_owner,p_contact,v_title,'Annual goals response: '||v_goal||'. Internal review only; no marketing permission or automatic outreach.');
  end loop;
  insert into public.audit_logs(owner_id,action,entity_type,entity_id,metadata)
    values(p_owner,'ANNUAL_GOALS_SUBMITTED','campaign_recipient',p_recipient,
      jsonb_build_object('campaign_id',p_campaign,'contact_id',p_contact,'goals',v_goals,'outbound_authorized',false));
  return 'saved';
end;
$$;
revoke all on function public.record_annual_goals_candidate(text,uuid,uuid,uuid,text[]) from public, anon, authenticated;
grant execute on function public.record_annual_goals_candidate(text,uuid,uuid,uuid,text[]) to service_role;
