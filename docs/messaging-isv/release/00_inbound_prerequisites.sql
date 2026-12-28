-- REVIEW ONLY. Production catalog check found both tables absent. STOP if that changes.
-- No contacts, provider resources, credentials or existing rows are changed.
begin;
create table public.inbound_communications(
 id uuid primary key default gen_random_uuid(), owner_id text not null, provider_id text not null,
 kind text not null check(kind in ('sms','call')), contact_id uuid references public.contacts(id) on delete set null,
 from_number text not null,to_number text not null,body text not null default '',status text not null,
 classification text not null default 'Needs review',duration integer,received_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),unique(owner_id,provider_id,kind)
);
create table public.communication_suppressions(
 owner_id text not null,phone text not null,channel text not null default 'sms' check(channel='sms'),
 reason text not null,created_at timestamptz not null default now(),primary key(owner_id,phone,channel)
);
alter table public.inbound_communications enable row level security;
alter table public.communication_suppressions enable row level security;
revoke all on public.inbound_communications,public.communication_suppressions from public,anon,authenticated;
grant select,insert on public.inbound_communications,public.communication_suppressions to service_role;
commit;
