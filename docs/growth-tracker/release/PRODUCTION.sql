-- REVIEW ONLY. Requires explicit Production SQL approval and current completed backup/PITR.
-- Target: qlochlyyimulyzzrzyac. Keep GROWTH_TRACKER_ENABLED disabled until acceptance passes.
-- Both reviewed source migrations execute atomically; no customer records are inserted.
begin;
do $$ begin
 if to_regclass('public.business_growth_records') is not null or to_regclass('public.business_growth_versions') is not null or to_regclass('public.business_growth_receipts') is not null then raise exception 'STOP: Growth schema changed; re-verify before execution';end if;
 if (select data_type from information_schema.columns where table_schema='public' and table_name='contacts' and column_name='id') is distinct from 'uuid' then raise exception 'STOP: Contact schema mismatch';end if;
 if (select data_type from information_schema.columns where table_schema='public' and table_name='contacts' and column_name='owner_id') is distinct from 'text' then raise exception 'STOP: Owner schema mismatch';end if;
 if (select data_type from information_schema.columns where table_schema='public' and table_name='audit_logs' and column_name='entity_id') is distinct from 'uuid' then raise exception 'STOP: Audit schema mismatch';end if;
end $$;

-- Source: 20261205163824_business_growth_tracker.sql
-- Review and isolated testing only. No Production execution is authorized by this file.
create table public.business_growth_records (
 id uuid primary key,owner_id text not null,record_type text not null check(record_type in ('goal','revenue')),
 payload jsonb not null check(jsonb_typeof(payload)='object'),version integer not null default 1 check(version>0),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 contact_id uuid generated always as (case when record_type='revenue' then nullif(payload->>'contactId','')::uuid end) stored references public.contacts(id) on delete restrict,
 goal_year integer generated always as (case when record_type='goal' then (payload->>'year')::integer end) stored,
 unique(owner_id,id),check(record_type<>'goal' or goal_year between 2020 and 2100),
 check(payload->>'currency' is not null and payload->>'currency'='USD'),check(record_type<>'revenue' or length(trim(payload->>'reference')) between 3 and 120)
);
create index growth_owner_type_date on public.business_growth_records(owner_id,record_type,updated_at desc,id);
create index growth_owner_contact on public.business_growth_records(owner_id,contact_id) where contact_id is not null;
create unique index growth_one_goal_year on public.business_growth_records(owner_id,goal_year) where record_type='goal';
create unique index growth_revenue_reference on public.business_growth_records(owner_id,lower(trim(payload->>'reference'))) where record_type='revenue';
create unique index growth_distinct_transaction on public.business_growth_records(owner_id,lower(regexp_replace(trim(payload->>'propertyAddress'),'\s+',' ','g')),coalesce(payload->>'contactId',''),(payload->>'transactionType'),coalesce(payload->>'actualCloseDate',payload->>'expectedCloseDate','')) where record_type='revenue' and payload->>'status'<>'canceled';
create unique index growth_one_task_transaction on public.business_growth_records(owner_id,(payload->>'taskTransactionId')) where record_type='revenue' and nullif(payload->>'taskTransactionId','') is not null;
create table public.business_growth_versions(
 owner_id text not null,record_id uuid not null,version integer not null,record_type text not null,payload jsonb not null,operation_id uuid not null,
 saved_at timestamptz not null default now(),primary key(owner_id,record_id,version),foreign key(owner_id,record_id) references public.business_growth_records(owner_id,id)
);
create table public.business_growth_receipts(
 owner_id text not null,operation_id uuid not null,record_id uuid not null,request jsonb not null,result jsonb not null,
 created_at timestamptz not null default now(),primary key(owner_id,operation_id),foreign key(owner_id,record_id) references public.business_growth_records(owner_id,id)
);
create function public.guard_growth_record_owner() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare contact uuid;task uuid;linked_contact uuid;
begin
 if tg_op='UPDATE' and (new.owner_id<>old.owner_id or new.id<>old.id or new.record_type<>old.record_type) then raise exception 'GROWTH_NOT_FOUND';end if;
 if new.record_type='revenue' then
  contact:=nullif(new.payload->>'contactId','')::uuid;task:=nullif(new.payload->>'taskTransactionId','')::uuid;
  if contact is not null and not exists(select 1 from public.contacts where id=contact and owner_id=new.owner_id) then raise exception 'GROWTH_NOT_FOUND';end if;
  if task is not null then
   if to_regclass('public.task_transactions') is null then raise exception 'GROWTH_LINK_UNAVAILABLE';end if;
   execute 'select contact_id from public.task_transactions where id=$1 and owner_id=$2' into linked_contact using task,new.owner_id;
   if linked_contact is null or contact is null or linked_contact<>contact then raise exception 'GROWTH_NOT_FOUND';end if;
  end if;
 end if;
 return new;
end $$;
create trigger growth_owned_records before insert or update on public.business_growth_records for each row execute function public.guard_growth_record_owner();
create function public.save_business_growth_record(p_owner text,p_id uuid,p_kind text,p_expected integer,p_operation uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare previous public.business_growth_records; saved public.business_growth_records; receipt public.business_growth_receipts; request_data jsonb; result_data jsonb;
begin
 if coalesce(p_owner,'')='' or p_kind not in ('goal','revenue') or p_expected<0 or p_expected is null or p_id is null or p_operation is null or p_payload is null then raise exception 'GROWTH_INVALID';end if;
 request_data:=jsonb_build_object('id',p_id,'kind',p_kind,'expected',p_expected,'payload',p_payload);
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':growth-operation:'||p_operation,0));
 select * into receipt from public.business_growth_receipts where owner_id=p_owner and operation_id=p_operation;
 if found then
  if receipt.request<>request_data then raise exception 'GROWTH_CONFLICT';end if;
  return receipt.result;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':growth-record:'||p_id,0));
 select * into previous from public.business_growth_records where id=p_id for update;
 if found then
  if previous.owner_id<>p_owner or previous.record_type<>p_kind then raise exception 'GROWTH_NOT_FOUND';end if;
  if previous.version<>p_expected then raise exception 'GROWTH_CONFLICT';end if;
  update public.business_growth_records set payload=p_payload,version=version+1,updated_at=now() where id=p_id and owner_id=p_owner returning * into saved;
 else
  if p_expected<>0 then raise exception 'GROWTH_CONFLICT';end if;
  insert into public.business_growth_records(id,owner_id,record_type,payload) values(p_id,p_owner,p_kind,p_payload) returning * into saved;
 end if;
 insert into public.business_growth_versions(owner_id,record_id,version,record_type,payload,operation_id) values(p_owner,p_id,saved.version,p_kind,p_payload,p_operation);
 result_data:=to_jsonb(saved);
 insert into public.business_growth_receipts(owner_id,operation_id,record_id,request,result) values(p_owner,p_operation,p_id,request_data,result_data);
 insert into public.audit_logs(owner_id,action,entity_type,entity_id,metadata) values(p_owner,'GROWTH_RECORD_SAVED','business_growth',p_id,jsonb_build_object('kind',p_kind,'version',saved.version,'operationId',p_operation));
 return result_data;
exception when unique_violation then raise exception 'GROWTH_DUPLICATE';
end $$;
alter table public.business_growth_records enable row level security;
alter table public.business_growth_versions enable row level security;
alter table public.business_growth_receipts enable row level security;
revoke all on public.business_growth_records,public.business_growth_versions,public.business_growth_receipts from public,anon,authenticated;
grant select,insert,update on public.business_growth_records to service_role;
grant select,insert on public.business_growth_versions,public.business_growth_receipts to service_role;
revoke all on function public.guard_growth_record_owner(),public.save_business_growth_record(text,uuid,text,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.guard_growth_record_owner(),public.save_business_growth_record(text,uuid,text,integer,uuid,jsonb) to service_role;

-- Source: 20261205222304_growth_ledger_service_grants.sql
-- Additive permission repair. Original 20261205163824 migration remains unchanged.
-- Supabase may grant ALL to service_role through creator default privileges.
-- Clear inherited direct grants before restoring only the ledger operations required.
revoke all on public.business_growth_records,
 public.business_growth_versions,public.business_growth_receipts
 from public,anon,authenticated,service_role;
grant select,insert,update on public.business_growth_records to service_role;
grant select,insert on public.business_growth_versions,public.business_growth_receipts to service_role;
commit;
