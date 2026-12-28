-- Read-only projection refinement. Reuses the existing filtered rows; no new table or data writes.
begin;
create or replace function public.read_contact_pipeline(p_owner text,p_query jsonb) returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare result_data jsonb;grouping text:=coalesce(p_query->>'groupBy','none');requested_stage uuid:=nullif(p_query->>'stageId','')::uuid;requested_group text:=p_query->>'groupKey';size integer:=coalesce((p_query->>'pageSize')::int,25);page integer:=coalesce((p_query->>'page')::int,1);group_page integer:=coalesce((p_query->>'groupPage')::int,1);
begin
 if coalesce(p_owner,'')='' or size not between 1 and 50 or page not between 1 and 100000 or group_page not between 1 and 100000 then raise exception 'PIPELINE_INVALID';end if;
 if (select count(*) from public.contact_pipeline_stages where owner_id=p_owner and is_system)<>3 then return jsonb_build_object('ownerId',p_owner,'configured',false,'stages','[]'::jsonb,'groups','[]'::jsonb);end if;
 if requested_stage is not null and not exists(select 1 from public.contact_pipeline_stages where id=requested_stage and owner_id=p_owner and not archived) then raise exception 'PIPELINE_NOT_FOUND';end if;
 with rows as materialized (select * from public.contact_pipeline_rows(p_owner,coalesce(p_query->'filters','{}'::jsonb),grouping)),
 groups as materialized (select r.group_key as key,min(r.group_label) as label,count(distinct r.contact_id) as count from rows r group by r.group_key),
 shown as (select * from groups order by lower(label),key limit 5 offset (group_page-1)*5),
 buckets as (select r.group_key,r.stage_id,count(distinct r.contact_id) as count from rows r join shown g on g.key=r.group_key group by r.group_key,r.stage_id),
 cards as (select r.contact_id,r.contact,r.stage_id,r.position_version from rows r where r.stage_id=requested_stage and r.group_key=requested_group order by
  case when coalesce(p_query->>'sort','name-asc')='recent' then public.contact_pipeline_safe_time(r.contact->>'created_at') end desc nulls last,
  case when coalesce(p_query->>'sort','name-asc')<>'name-desc' then lower(concat_ws(' ',r.contact->>'first_name',r.contact->>'last_name')) end asc,
  case when p_query->>'sort'='name-desc' then lower(concat_ws(' ',r.contact->>'first_name',r.contact->>'last_name')) end desc,r.contact_id limit size offset (page-1)*size)
 select jsonb_build_object('ownerId',p_owner,'configured',true,'stages',(select coalesce(jsonb_agg(to_jsonb(s) order by s.sort_order,s.id),'[]'::jsonb) from public.contact_pipeline_stages s where s.owner_id=p_owner and not s.archived),'groups',coalesce((select jsonb_agg(to_jsonb(g) order by lower(g.label),g.key) from shown g),'[]'::jsonb),'groupCount',(select count(*) from groups),'groupPage',group_page,'groupPages',greatest(1,ceil((select count(*) from groups)/5.0)),'total',(select count(distinct contact_id) from rows),'activeTotal',(select count(distinct r.contact_id) from rows r join public.contact_pipeline_stages s on s.id=r.stage_id and s.owner_id=p_owner where s.system_stage='active-lead'),'buckets',coalesce((select jsonb_agg(jsonb_build_object('groupKey',group_key,'stageId',stage_id,'count',count)) from buckets),'[]'::jsonb),'contacts',coalesce((select jsonb_agg((select jsonb_object_agg(key,value) from jsonb_each(contact) where key=any(array['id','first_name','last_name','phone','email','type','category','source','lead_type','property_address','budget','last_contacted','last_engagement_at','tags','created_at','pipelineVersion','pipelineStageId','complianceLabel']))) from cards),'[]'::jsonb),'page',page,'pageSize',size,'bucketTotal',(select count(distinct contact_id) from rows where stage_id=requested_stage and group_key=requested_group)) into result_data;
 return result_data;
end $$;
revoke all on function public.read_contact_pipeline(text,jsonb) from public,anon,authenticated;
grant execute on function public.read_contact_pipeline(text,jsonb) to service_role;
commit;
