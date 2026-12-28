-- Review/staging only. New Pipeline infrastructure is disabled until separately approved.
begin;
create table public.contact_pipeline_stages(
 id uuid primary key default gen_random_uuid(),owner_id text not null,name text not null check(length(trim(name)) between 1 and 80),
 system_stage text not null check(system_stage in ('cold-lead','active-lead','past-client')),color text not null check(color~'^#[0-9a-fA-F]{6}$'),
 is_system boolean not null default false,sort_order integer not null default 0 check(sort_order between 0 and 999),archived boolean not null default false,
 version integer not null default 1 check(version>0),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(owner_id,id),check(not is_system or not archived)
);
create unique index contact_pipeline_default_stage on public.contact_pipeline_stages(owner_id,system_stage) where is_system;
create unique index contact_pipeline_stage_name on public.contact_pipeline_stages(owner_id,lower(trim(name))) where not archived;
create index contact_pipeline_stage_owner_order on public.contact_pipeline_stages(owner_id,sort_order,id) where not archived;
create table public.contact_pipeline_positions(
 owner_id text not null,contact_id uuid not null references public.contacts(id) on delete cascade,stage_id uuid not null,
 version integer not null default 1 check(version>0),updated_at timestamptz not null default now(),primary key(owner_id,contact_id),unique(contact_id),
 foreign key(owner_id,stage_id) references public.contact_pipeline_stages(owner_id,id)
);
create index contact_pipeline_position_stage on public.contact_pipeline_positions(owner_id,stage_id,contact_id);
create table public.contact_pipeline_receipts(owner_id text not null,operation_id uuid not null,request jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(owner_id,operation_id));
create function public.contact_pipeline_segment(v text) returns text language sql immutable security invoker set search_path=public,pg_temp as $$
 select case when lower(coalesce(v,'')) like any(array['%past%','%closed%','%previous client%']) then 'past-client' when lower(coalesce(v,'')) like any(array['%active%','%warm%','%hot lead%']) then 'active-lead' else 'cold-lead' end
$$;
create function public.guard_contact_pipeline_owner() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' and new.owner_id<>old.owner_id then raise exception 'PIPELINE_NOT_FOUND';end if;
 if tg_table_name='contact_pipeline_positions' then
  if tg_op='UPDATE' and new.contact_id<>old.contact_id then raise exception 'PIPELINE_NOT_FOUND';end if;
  if not exists(select 1 from public.contacts where id=new.contact_id and owner_id=new.owner_id) then raise exception 'PIPELINE_NOT_FOUND';end if;
 else
  if tg_op='UPDATE' and (new.id<>old.id or new.system_stage<>old.system_stage or new.is_system<>old.is_system) then raise exception 'PIPELINE_MAPPING_IMMUTABLE';end if;
 end if;return new;
end $$;
create trigger contact_pipeline_stage_owner before insert or update on public.contact_pipeline_stages for each row execute function public.guard_contact_pipeline_owner();
create trigger contact_pipeline_position_owner before insert or update on public.contact_pipeline_positions for each row execute function public.guard_contact_pipeline_owner();
create function public.manage_contact_pipeline(p_owner text,p_operation uuid,p_action text,p_data jsonb) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare prior public.contact_pipeline_receipts;request_data jsonb;result_data jsonb;stage public.contact_pipeline_stages;contact public.contacts;position public.contact_pipeline_positions;item jsonb;target uuid;expected integer;order_index integer:=0;new_type text;prefix text;event_id uuid;event_name text;
begin
 if coalesce(p_owner,'')='' or p_operation is null or p_data is null or p_action not in ('initialize','save','archive','reorder','move') then raise exception 'PIPELINE_INVALID';end if;
 request_data:=jsonb_build_object('action',p_action,'data',p_data);
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':contact-pipeline',0));
 select * into prior from public.contact_pipeline_receipts where owner_id=p_owner and operation_id=p_operation;
 if found then if prior.request<>request_data then raise exception 'PIPELINE_CONFLICT';end if;return prior.result;end if;
 if p_action<>'initialize' and (select count(*) from public.contact_pipeline_stages where owner_id=p_owner and is_system)<>3 then raise exception 'PIPELINE_NOT_CONFIGURED';end if;
 if p_action='initialize' then
  insert into public.contact_pipeline_stages(owner_id,name,system_stage,color,is_system,sort_order) values
  (p_owner,'Cold leads','cold-lead','#9A7B4F',true,0),(p_owner,'Active leads','active-lead','#A77B58',true,1),(p_owner,'Past clients','past-client','#786A5A',true,2) on conflict do nothing;
  event_name:='PIPELINE_CONFIGURED';
 elsif p_action='save' then
  target:=coalesce(nullif(p_data->>'id','')::uuid,gen_random_uuid());expected:=(p_data->>'expectedVersion')::int;
  if expected is null or expected<0 or nullif(trim(p_data->>'name'),'') is null or length(trim(p_data->>'name'))>80 or coalesce(p_data->>'color','')!~'^#[0-9a-fA-F]{6}$' or coalesce(p_data->>'systemStage','') not in ('cold-lead','active-lead','past-client') then raise exception 'PIPELINE_INVALID';end if;
  select * into stage from public.contact_pipeline_stages where id=target for update;
  if found then
   if stage.owner_id<>p_owner or stage.archived then raise exception 'PIPELINE_NOT_FOUND';end if;
   if stage.version<>expected then raise exception 'PIPELINE_CONFLICT';end if;
   if stage.system_stage<>p_data->>'systemStage' then raise exception 'PIPELINE_MAPPING_IMMUTABLE';end if;
   update public.contact_pipeline_stages set name=trim(p_data->>'name'),color=p_data->>'color',version=version+1,updated_at=now() where id=target and owner_id=p_owner returning * into stage;
  else
   if expected<>0 then raise exception 'PIPELINE_CONFLICT';end if;
   if (select count(*) from public.contact_pipeline_stages where owner_id=p_owner and not archived)>=30 then raise exception 'PIPELINE_STAGE_LIMIT';end if;
   insert into public.contact_pipeline_stages(id,owner_id,name,system_stage,color,sort_order) values(target,p_owner,trim(p_data->>'name'),p_data->>'systemStage',p_data->>'color',(select coalesce(max(sort_order)+1,0) from public.contact_pipeline_stages where owner_id=p_owner and not archived)) returning * into stage;
  end if;event_id:=target;event_name:='PIPELINE_STAGE_SAVED';
 elsif p_action='archive' then
  target:=(p_data->>'id')::uuid;select * into stage from public.contact_pipeline_stages where id=target and owner_id=p_owner for update;
  if not found or stage.archived then raise exception 'PIPELINE_NOT_FOUND';end if;
  if stage.version is distinct from (p_data->>'expectedVersion')::int then raise exception 'PIPELINE_CONFLICT';end if;
  if stage.is_system then raise exception 'PIPELINE_SYSTEM_STAGE_REQUIRED';end if;
  update public.contact_pipeline_stages set archived=true,version=version+1,updated_at=now() where id=target and owner_id=p_owner;event_id:=target;event_name:='PIPELINE_STAGE_ARCHIVED';
 elsif p_action='reorder' then
  if jsonb_typeof(p_data->'stages') is distinct from 'array' or jsonb_array_length(p_data->'stages')<>(select count(*) from public.contact_pipeline_stages where owner_id=p_owner and not archived) or jsonb_array_length(p_data->'stages')<>(select count(distinct value->>'id') from jsonb_array_elements(p_data->'stages')) then raise exception 'PIPELINE_CONFLICT';end if;
  for item in select value from jsonb_array_elements(p_data->'stages') loop
   update public.contact_pipeline_stages set sort_order=order_index,version=version+1,updated_at=now() where id=(item->>'id')::uuid and owner_id=p_owner and not archived and version=(item->>'version')::int;
   if not found then raise exception 'PIPELINE_CONFLICT';end if;order_index:=order_index+1;
  end loop;event_name:='PIPELINE_STAGES_REORDERED';
 else
  target:=(p_data->>'stageId')::uuid;select * into stage from public.contact_pipeline_stages where id=target and owner_id=p_owner and not archived;
  if not found then raise exception 'PIPELINE_NOT_FOUND';end if;
  select * into contact from public.contacts where id=(p_data->>'contactId')::uuid and owner_id=p_owner for update;
  if not found then raise exception 'PIPELINE_NOT_FOUND';end if;
  if contact.type is distinct from (p_data->>'expectedType') then raise exception 'PIPELINE_CONFLICT';end if;
  select * into position from public.contact_pipeline_positions where owner_id=p_owner and contact_id=contact.id for update;
  if coalesce(position.version,0) is distinct from (p_data->>'expectedPositionVersion')::int then raise exception 'PIPELINE_CONFLICT';end if;
  prefix:=case when lower(coalesce(contact.type,'')) like '%commercial%' then 'Commercial' when lower(coalesce(contact.type,'')) like any(array['%residential%','%home buyer%','%home seller%']) then 'Residential' else '' end;
  new_type:=case stage.system_stage when 'past-client' then trim(prefix||' Past Client') when 'active-lead' then case when prefix='' then 'Active Lead' else 'Active '||prefix||' Lead' end else case when prefix='' then 'Cold Lead' else prefix||' Lead' end end;
  update public.contacts set type=new_type where id=contact.id and owner_id=p_owner;
  insert into public.contact_pipeline_positions(owner_id,contact_id,stage_id,version) values(p_owner,contact.id,stage.id,coalesce(position.version,0)+1) on conflict(owner_id,contact_id) do update set stage_id=excluded.stage_id,version=excluded.version,updated_at=now() returning * into position;
  result_data:=jsonb_build_object('ownerId',p_owner,'contact',jsonb_build_object('id',contact.id,'type',new_type,'pipelineStageId',stage.id,'pipelineVersion',position.version));
  event_id:=contact.id;event_name:='CONTACT_PIPELINE_STAGE_CHANGED';
 end if;
 if p_action<>'move' then result_data:=jsonb_build_object('ownerId',p_owner,'stages',coalesce((select jsonb_agg(to_jsonb(s) order by sort_order,id) from public.contact_pipeline_stages s where owner_id=p_owner and not archived),'[]'::jsonb));end if;
 insert into public.contact_pipeline_receipts(owner_id,operation_id,request,result) values(p_owner,p_operation,request_data,result_data);
 insert into public.audit_logs(owner_id,action,entity_type,entity_id,metadata) values(p_owner,event_name,'contact_pipeline',event_id,jsonb_build_object('operationId',p_operation,'action',p_action,'stageId',target));
 return result_data;
exception when unique_violation then raise exception 'PIPELINE_DUPLICATE';end $$;
alter table public.contact_pipeline_stages enable row level security;
alter table public.contact_pipeline_positions enable row level security;
alter table public.contact_pipeline_receipts enable row level security;
revoke all on public.contact_pipeline_stages,public.contact_pipeline_positions,public.contact_pipeline_receipts from public,anon,authenticated,service_role;
grant select,insert,update on public.contact_pipeline_stages,public.contact_pipeline_positions to service_role;
grant select,insert on public.contact_pipeline_receipts to service_role;
revoke all on function public.contact_pipeline_segment(text),public.guard_contact_pipeline_owner(),public.manage_contact_pipeline(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.contact_pipeline_segment(text),public.guard_contact_pipeline_owner(),public.manage_contact_pipeline(text,uuid,text,jsonb) to service_role;
create function public.contact_pipeline_safe_time(v text) returns timestamptz language plpgsql stable security invoker set search_path=public,pg_temp set timezone='UTC' as $$ begin return nullif(v,'')::timestamptz;exception when others then return null;end $$;
create function public.contact_pipeline_text_matches(c jsonb,term text) returns boolean language sql immutable security invoker set search_path=public,pg_temp as $$
 select coalesce(trim(term),'')='' or exists(select 1 from unnest(array[concat_ws(' ',c->>'first_name',c->>'last_name'),c->>'email',c->>'phone',c->>'source',c->>'type',c->>'category',c->>'notes']) value where strpos(lower(coalesce(value,'')),lower(trim(term)))>0) or exists(select 1 from jsonb_array_elements_text(case when jsonb_typeof(c->'tags')='array' then c->'tags' else '[]'::jsonb end) tag where strpos(lower(tag),lower(trim(term)))>0)
$$;
create function public.contact_pipeline_rows(p_owner text,p_filters jsonb,p_group text)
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
 select distinct e.id,e.assigned_stage,'v:'||lower(regexp_replace(trim(e.label),'\s+',' ','g')),e.label,e.data||jsonb_build_object('pipelineVersion',e.pv,'pipelineStageId',e.assigned_stage,'complianceLabel',e.compliance),e.pv from expanded e;
end $$;
create function public.read_contact_pipeline(p_owner text,p_query jsonb) returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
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
 select jsonb_build_object('ownerId',p_owner,'configured',true,'stages',(select coalesce(jsonb_agg(to_jsonb(s) order by s.sort_order,s.id),'[]'::jsonb) from public.contact_pipeline_stages s where s.owner_id=p_owner and not s.archived),'groups',coalesce((select jsonb_agg(to_jsonb(g) order by lower(g.label),g.key) from shown g),'[]'::jsonb),'groupCount',(select count(*) from groups),'groupPage',group_page,'groupPages',greatest(1,ceil((select count(*) from groups)/5.0)),'total',(select count(distinct contact_id) from rows),'buckets',coalesce((select jsonb_agg(jsonb_build_object('groupKey',group_key,'stageId',stage_id,'count',count)) from buckets),'[]'::jsonb),'contacts',coalesce((select jsonb_agg((select jsonb_object_agg(key,value) from jsonb_each(contact) where key=any(array['id','first_name','last_name','phone','email','type','category','source','lead_type','property_address','budget','last_contacted','last_engagement_at','tags','created_at','pipelineVersion','pipelineStageId','complianceLabel']))) from cards),'[]'::jsonb),'page',page,'pageSize',size,'bucketTotal',(select count(distinct contact_id) from rows where stage_id=requested_stage and group_key=requested_group)) into result_data;
 return result_data;
end $$;
create function public.read_contact_pipeline_financials(p_owner text,p_query jsonb) returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare result_data jsonb;
begin
 if to_regclass('public.business_growth_records') is null then return jsonb_build_object('available',false,'records','[]'::jsonb);end if;
 execute $sql$ select jsonb_build_object('available',true,'records',coalesce(jsonb_agg(to_jsonb(record)),'[]'::jsonb)) from (
  select g.id,g.owner_id,g.payload,r.stage_id,array_agg(distinct r.group_key) as group_keys
  from public.business_growth_records g join public.contact_pipeline_rows($1,coalesce($2->'filters','{}'::jsonb),coalesce($2->>'groupBy','none')) r on r.contact_id=g.contact_id
  where g.owner_id=$1 and g.record_type='revenue' and r.group_key in (select jsonb_array_elements_text($2->'groupKeys'))
  group by g.id,g.owner_id,g.payload,r.stage_id limit 10001
 ) record $sql$ into result_data using p_owner,p_query;
 return result_data;
end $$;
revoke all on function public.contact_pipeline_safe_time(text),public.contact_pipeline_text_matches(jsonb,text),public.contact_pipeline_rows(text,jsonb,text),public.read_contact_pipeline(text,jsonb),public.read_contact_pipeline_financials(text,jsonb) from public,anon,authenticated;
grant execute on function public.contact_pipeline_safe_time(text),public.contact_pipeline_text_matches(jsonb,text),public.contact_pipeline_rows(text,jsonb,text),public.read_contact_pipeline(text,jsonb),public.read_contact_pipeline_financials(text,jsonb) to service_role;
commit;
