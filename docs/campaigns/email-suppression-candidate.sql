-- Review-only additive candidate. Apply only through the approved release process.
-- Subscription email is address-scoped; do not use the SMS-only suppression table.
-- Do not infer historical addresses from editable contacts or backfill messages.
create table public.email_suppressions (
  owner_id text not null check (length(owner_id) between 1 and 128),
  email_address text not null check (
    email_address = lower(btrim(email_address))
    and length(email_address) between 3 and 254
    and email_address ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$'
  ),
  reason text not null check (reason in ('unsubscribe','complaint','bounce')),
  created_at timestamptz not null default now(),
  primary key (owner_id,email_address)
);
alter table public.email_suppressions enable row level security;
revoke all on table public.email_suppressions from public,anon,authenticated;
grant select,insert on table public.email_suppressions to service_role;
alter table public.outbound_messages add column email_destination text
  check (email_destination is null or (
    channel='email' and email_destination=lower(btrim(email_destination))
    and length(email_destination) between 3 and 254
    and email_destination ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$'
  ));

-- Internal final-address guard; does NOT grant consent or authorize a provider.
-- Existing all-channel DNC/opt-out/negative consent on ANY duplicate address remains respected.
create function public.email_address_blocked_candidate(p_owner text,p_email text)
returns boolean language sql stable security invoker set search_path=''
as $$
  select case when p_owner is null or length(p_owner) not between 1 and 128
    or p_email is null or length(btrim(p_email)) not between 3 and 254
    or lower(btrim(p_email)) !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$'
    then true else
    exists(select 1 from public.email_suppressions s
      where s.owner_id=p_owner and s.email_address=lower(btrim(p_email)))
    or exists(select 1 from public.contacts c where c.owner_id=p_owner
      and lower(btrim(c.email))=lower(btrim(p_email))
      and (coalesce(c.dnc,false) or coalesce(c.opt_out_requested,false)
        or exists(select 1 from public.consent_records r where r.owner_id=p_owner
          and r.contact_id=c.id and lower(btrim(r.status)) in ('no','revoked','opted out','opt-out','denied','withdrawn'))))
    end
$$;
revoke all on function public.email_address_blocked_candidate(text,text) from public,anon,authenticated;
grant execute on function public.email_address_blocked_candidate(text,text) to service_role;

-- Only an already authenticated, correlated webhook with exact recorded destination can
-- create address suppression. No editable contact-address inference, no SMS/DNC mutation.
-- Historical records without a destination require explicit reconciliation; never guess.
create function public.record_email_suppression_candidate(
  p_owner text,p_message uuid,p_email text,p_event_type text
) returns boolean language plpgsql security invoker set search_path=''
as $$
begin
  if p_event_type is null or p_event_type not in ('opt_out','bounced')
    or p_owner is null or p_message is null or p_email is null then return false; end if;
  if not exists(select 1 from public.outbound_messages m
    join public.outbound_delivery_events e on e.message_id=m.id and e.owner_id=m.owner_id and e.provider=m.provider
    where m.owner_id=p_owner and m.id=p_message and m.channel='email' and m.provider='resend'
    and m.email_destination=lower(btrim(p_email))
    and m.submission_status='accepted' and nullif(m.provider_message_id,'') is not null
    and e.event_type=p_event_type and e.source='webhook') then return false; end if;
  insert into public.email_suppressions(owner_id,email_address,reason)
    values(p_owner,lower(btrim(p_email)),case when p_event_type='opt_out' then 'complaint' else 'bounce' end)
    on conflict(owner_id,email_address) do nothing;
  return true;
end
$$;
revoke all on function public.record_email_suppression_candidate(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_email_suppression_candidate(text,uuid,text,text) to service_role;
