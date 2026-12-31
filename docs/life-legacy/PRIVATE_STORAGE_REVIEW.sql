-- Review first. No automatic migration. Apply only to verified isolated QA, then separately authorized Production.
begin;
create table public.private_life_legacy (
 owner_id text not null,
 record_key text not null check(record_key='annual' or record_key ~ '^2027-[0-9]{2}-[0-9]{2}$'),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=60000),
 version integer not null check(version>0),
 updated_at timestamptz not null default now(),
 primary key(owner_id,record_key)
);
alter table public.private_life_legacy enable row level security;
alter table public.private_life_legacy force row level security;
revoke all on public.private_life_legacy from public,anon,authenticated,service_role;
grant select,insert,update on public.private_life_legacy to service_role;
create function public.save_private_life_legacy(p_owner text,p_key text,p_expected integer,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result public.private_life_legacy;
begin
 if p_owner is null or length(p_owner)=0 or p_expected is null or p_expected<0 or p_payload is null then raise exception 'LIFE_LEGACY_INVALID'; end if;
 if p_expected=0 then
  insert into public.private_life_legacy(owner_id,record_key,payload,version) values(p_owner,p_key,p_payload,1)
  on conflict(owner_id,record_key) do nothing returning * into result;
 else
  update public.private_life_legacy set payload=p_payload,version=version+1,updated_at=now()
  where owner_id=p_owner and record_key=p_key and version=p_expected returning * into result;
 end if;
 if result.owner_id is null then raise exception 'LIFE_LEGACY_CONFLICT';end if;
 return to_jsonb(result);
end;$$;
revoke all on function public.save_private_life_legacy(text,text,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_private_life_legacy(text,text,integer,jsonb) to service_role;
commit;
