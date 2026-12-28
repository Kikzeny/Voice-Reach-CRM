-- Preserve one card per contact/group when tags differ only by case or whitespace.
begin;
create or replace function public.contact_pipeline_rows(p_owner text,p_filters jsonb,p_group text)
returns table(contact_id uuid,stage_id uuid,group_key text,group_label text,contact jsonb,position_version integer)
language plpgsql stable security invoker set search_path=public,pg_temp as $$
begin
 if coalesce(p_owner,'')='' or p_group not in ('none','relationship','category','source','tags','priority','assignee') then raise exception 'PIPELINE_INVALID';end if;
 return query with latest_consent as materialized (
  select distinct on (r.contact_id) r.contact_id,r.status from public.consent_records r where r.owner_id=p_owner order by r.contact_id,r.created_at desc,r.id desc
 ), base as materialized (
  select c.id,to_jsonb(c) as data,public.contact_pipeline_segment(c.type) as segment,
   greatest(public.contact_pipeline_safe_time(to_jsonb(c)->>'last_contacted'),public.contact_pipeline_safe_time(to_jsonb(c)->>'last_engagement_at')) as activity,
   case when coalesce((to_jsonb(c)->>'dnc')::boolean,false) or coalesce((to_jsonb(c)->>'opt_out_requested')::boolean,false) or r.status='No' then 'blocked' when r.status='Yes' then 'valid' else 'pending' end as compliance
  from public.contacts c left join latest_consent r on r.contact_id=c.id where c.owner_id=p_owner
 ), filtered as materialized (
  select b.* from base b where public.contact_pipeline_text_matches(b.data,p_filters->>'search') and public.contact_pipeline_text_matches(b.data,p_filters->>'q')
  and (coalesce(p_filters->>'segment','all')='all' or b.segment=p_filters->>'segment')
  and (coalesce(p_filters->>'type','all')='all' or b.data->>'type'=p_filters->>'type')
  and (coalesce(p_filters->>'source','all')='all' or b.data->>'source'=p_filters->>'source')
  and (coalesce(p_filters->>'category','all')='all' or lower(regexp_replace(trim(b.data->>'category'),'\s+',' ','g'))=lower(regexp_replace(trim(p_filters->>'category'),'\s+',' ','g')) or (lower(p_filters->>'category') in ('residential','commercial') and strpos(lower(b.data->>'type'),lower(p_filters->>'category'))>0))
  and (coalesce(p_filters->>'compliance','all')='all' or b.compliance=p_filters->>'compliance')
  and (coalesce(p_filters->>'activity','all')='all' or (p_filters->>'activity'='none' and b.activity is null) or (p_filters->>'activity' in ('7','30') and b.activity between now()-make_interval(days=>case p_filters->>'activity' when '7' then 7 else 30 end) and now()))
 ), placed as materialized (
  select f.*,coalesce(custom.id,defaults.id) as assigned_stage,coalesce(pos.version,0) as pv
  from filtered f left join public.contact_pipeline_positions pos on pos.owner_id=p_owner and pos.contact_id=f.id
  left join public.contact_pipeline_stages custom on custom.owner_id=p_owner and custom.id=pos.stage_id and not custom.archived and custom.system_stage=f.segment
  join public.contact_pipeline_stages defaults on defaults.owner_id=p_owner and defaults.is_system and defaults.system_stage=f.segment and not defaults.archived
 ), expanded as (
  select p.*,case p_group when 'none' then 'All relationships' when 'relationship' then case when lower(coalesce(data->>'lead_type','')) like '%buyer%' then 'Buyer' when lower(coalesce(data->>'lead_type','')) like '%seller%' then 'Seller' when lower(coalesce(data->>'lead_type','')) like '%rent%' then 'Rental' when lower(coalesce(data->>'lead_type','')) like '%commercial%' or lower(coalesce(data->>'type','')) like '%commercial%' then 'Commercial' else 'Unclassified' end
   when 'category' then coalesce(nullif(trim(data->>'category'),''),'Uncategorized') when 'source' then coalesce(nullif(trim(data->>'source'),''),'Unspecified source') when 'priority' then coalesce(nullif(trim(data->>'priority'),''),'Unspecified priority') when 'assignee' then coalesce(nullif(trim(data->>'assigned_agent'),''),'Unassigned') when 'tags' then coalesce(nullif(trim(tag.value),''),'Untagged') end as label
  from placed p left join lateral jsonb_array_elements_text(case when p_group='tags' and jsonb_typeof(p.data->'tags')='array' and jsonb_array_length(p.data->'tags')>0 then p.data->'tags' else '[null]'::jsonb end) tag(value) on true
 )
 select distinct on(e.id,e.assigned_stage,lower(regexp_replace(trim(e.label),'\s+',' ','g'))) e.id,e.assigned_stage,'v:'||lower(regexp_replace(trim(e.label),'\s+',' ','g')),e.label,e.data||jsonb_build_object('pipelineVersion',e.pv,'pipelineStageId',e.assigned_stage,'complianceLabel',e.compliance),e.pv from expanded e order by e.id,e.assigned_stage,lower(regexp_replace(trim(e.label),'\s+',' ','g')),e.label;
end $$;
revoke all on function public.contact_pipeline_rows(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.contact_pipeline_rows(text,jsonb,text) to service_role;
commit;
