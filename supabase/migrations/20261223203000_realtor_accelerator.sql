-- Additive, service-only acquisition state. No subscriber entitlements or campaign
-- consent records are upgraded by these functions. Deploy only after isolated QA.
begin;

create table public.accelerator_leads (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  email text not null check (email = lower(btrim(email)) and length(email) between 3 and 320),
  name text not null check (length(btrim(name)) between 0 and 100),
  marketing_state text not null default 'not_requested'
    check (marketing_state in ('not_requested','pending','confirmed','suppressed')),
  confirm_hash text unique check (confirm_hash is null or confirm_hash ~ '^[0-9a-f]{64}$'),
  confirm_expires_at timestamptz,
  pending_request_id uuid,
  confirmed_request_id uuid,
  confirmed_at timestamptz,
  suppressed_at timestamptz,
  suppression_reason text check (suppression_reason is null or suppression_reason in ('crm_opt_out','unsubscribe','provider_bounce','provider_complaint','provider_blocked')),
  unsub_hash text not null unique check (unsub_hash ~ '^[0-9a-f]{64}$'),
  provider_blocked boolean not null default false,
  contact_id uuid references public.contacts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,email),
  unique(id,owner_id),
  check ((confirm_hash is null) = (confirm_expires_at is null)),
  check ((confirm_hash is null) = (pending_request_id is null)),
  check ((confirmed_at is null) = (confirmed_request_id is null)),
  check ((suppressed_at is null) = (suppression_reason is null)),
  check ((marketing_state='suppressed') = (suppressed_at is not null)),
  check (marketing_state<>'confirmed' or confirmed_at is not null)
);

create table public.accelerator_requests (
  request_id uuid primary key,
  lead_id uuid not null,
  owner_id text not null,
  marketing_requested boolean not null,
  consent_version text not null,
  attribution jsonb not null default '{}'::jsonb,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  provider_message_id text unique,
  delivery_status text not null default 'pending'
    check (delivery_status in ('pending','accepted','delivered','failed','bounced','complained','blocked')),
  check (jsonb_typeof(attribution)='object'),
  unique(request_id,lead_id,owner_id),
  foreign key(lead_id,owner_id) references public.accelerator_leads(id,owner_id) on delete restrict
);
-- The request record contains the exact disclosure version and attribution.
-- Deferrable composite FKs guarantee consent evidence belongs to the same lead
-- and owner (initial request and lead are created in the same transaction).
alter table public.accelerator_leads
  add constraint accelerator_pending_request_scope
    foreign key(pending_request_id,id,owner_id) references public.accelerator_requests(request_id,lead_id,owner_id)
    deferrable initially deferred,
  add constraint accelerator_confirmed_request_scope
    foreign key(confirmed_request_id,id,owner_id) references public.accelerator_requests(request_id,lead_id,owner_id)
    deferrable initially deferred;

create index accelerator_requests_created on public.accelerator_requests(created_at);
create index accelerator_requests_lead_created on public.accelerator_requests(lead_id,created_at);

create table public.accelerator_events (
  provider_event_id text primary key,
  provider_message_id text not null references public.accelerator_requests(provider_message_id) on delete restrict,
  event_type text not null,
  created_at timestamptz not null default now()
);

alter table public.accelerator_leads enable row level security;
alter table public.accelerator_requests enable row level security;
alter table public.accelerator_events enable row level security;
revoke all on public.accelerator_leads,public.accelerator_requests,public.accelerator_events from public,anon,authenticated;
grant select,insert,update on public.accelerator_leads,public.accelerator_requests,public.accelerator_events to service_role;

-- Application must resolve the server-only, verified acquisition owner before
-- invoking this RPC. It must enforce the exact QA/Production binding. No
-- caller-supplied owner or raw tokens are accepted by the public HTTP handler.
-- Provider transport MUST use request_id as the idempotency key on all retries.
create function public.accelerator_begin(
  p_owner text,p_request uuid,p_email text,p_name text,p_marketing boolean,
  p_version text,p_attribution jsonb,p_digest text,p_confirm_hash text,p_unsub_hash text
) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  v_now timestamptz := clock_timestamp();
  v_email text := lower(btrim(p_email));
  v_name text := btrim(coalesce(p_name,''));
  v_lead public.accelerator_leads%rowtype;
  v_req public.accelerator_requests%rowtype;
  v_contact uuid;
  v_crm_suppressed boolean := false;
  v_limit integer;
  v_used bigint;
  v_new_contact boolean := false;
  v_send boolean;
begin
  if p_owner is null or p_owner !~ '^[A-Za-z0-9_-]{1,128}$'
    or p_request is null
    or v_email is null or length(v_email) not between 3 and 320 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or length(v_name)>100
    or p_marketing is null or p_version is null or p_version !~ '^[A-Za-z0-9._-]{1,80}$'
    or p_attribution is null or jsonb_typeof(p_attribution)<>'object' or octet_length(p_attribution::text)>3000
    or coalesce(length(btrim(p_attribution->>'disclosure')),0) not between 1 and 1000
    or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
    or p_unsub_hash is null or p_unsub_hash !~ '^[0-9a-f]{64}$'
    or (p_confirm_hash is not null and p_confirm_hash !~ '^[0-9a-f]{64}$')
    or (p_marketing and p_confirm_hash is null)
    or p_confirm_hash=p_unsub_hash
  then raise exception using errcode='22023',message='invalid_accelerator_request'; end if;

  -- A single lock makes global and per-address rate checks atomic and serializes
  -- this acquisition funnel's CRM dedupe. Existing CRM import/manual routes have
  -- different identities; their rows are never rewritten or merged here.
  perform pg_advisory_xact_lock(hashtextextended('myari-accelerator-request-v1',0));
  select * into v_req from public.accelerator_requests where request_id=p_request;
  if found then
    if v_req.owner_id<>p_owner or v_req.digest<>p_digest then
      raise exception using errcode='22023',message='request_conflict';
    end if;
    select * into strict v_lead from public.accelerator_leads where id=v_req.lead_id and owner_id=p_owner for update;
    if v_lead.email<>v_email or v_req.marketing_requested<>p_marketing
       or v_req.consent_version<>p_version or v_lead.unsub_hash<>p_unsub_hash then
      raise exception using errcode='22023',message='request_conflict';
    end if;
    if v_req.provider_message_id is not null then
      return jsonb_build_object('send',false,'receiptId',v_req.request_id,'alreadyAccepted',true,'includeConfirmation',false,'leadId',v_lead.id);
    end if;
    if v_req.created_at<v_now-interval '1 hour' then
      raise exception using errcode='22023',message='request_expired';
    end if;
    select coalesce(bool_or(dnc or opt_out_requested),false) into v_crm_suppressed
      from public.contacts where owner_id=p_owner and lower(btrim(email))=v_email;
    if v_crm_suppressed and v_lead.marketing_state<>'suppressed' then
      update public.accelerator_leads set marketing_state='suppressed',confirm_hash=null,confirm_expires_at=null,pending_request_id=null,
        suppressed_at=coalesce(suppressed_at,v_now),suppression_reason=coalesce(suppression_reason,'crm_opt_out'),updated_at=v_now
        where id=v_lead.id returning * into v_lead;
    end if;
    v_send := v_req.delivery_status='pending' and not v_lead.provider_blocked and not v_crm_suppressed;
    return jsonb_build_object('send',v_send,'receiptId',v_req.request_id,'alreadyAccepted',false,
      'includeConfirmation',v_send and p_marketing and v_lead.marketing_state='pending'
        and coalesce(v_lead.pending_request_id=p_request and v_lead.confirm_hash=p_confirm_hash and v_lead.confirm_expires_at>v_now,false),
      'leadId',v_lead.id);
  end if;

  if (select count(*) from public.accelerator_requests where created_at>=v_now-interval '1 hour')>=10
    or (select count(*) from public.accelerator_requests where created_at>=v_now-interval '24 hours')>=50
    or (select count(*) from public.accelerator_requests r join public.accelerator_leads l on l.id=r.lead_id
        where l.email=v_email and r.created_at>=v_now-interval '24 hours')>=2
  then raise exception using errcode='P0001',message='rate_limited'; end if;

  -- Any prior opted-out duplicate address blocks marketing; generic consent
  -- never confers permission for this funnel. Never mutate existing contacts.
  select coalesce(bool_or(dnc or opt_out_requested),false) into v_crm_suppressed
    from public.contacts where owner_id=p_owner and lower(btrim(email))=v_email;
  select id into v_contact from public.contacts where owner_id=p_owner and lower(btrim(email))=v_email
    order by created_at,id limit 1;
  select * into v_lead from public.accelerator_leads where owner_id=p_owner and email=v_email for update;
  if found then
    if v_lead.unsub_hash<>p_unsub_hash then
      raise exception using errcode='22023',message='request_conflict';
    end if;
    -- Reuse the original contact when still linked; if manually deleted, resolve
    -- an existing matching address, but do not recreate an unwanted CRM record.
    if v_lead.contact_id is not null then
      if not exists(select 1 from public.contacts where id=v_lead.contact_id and owner_id=p_owner) then
        raise exception using errcode='22023',message='contact_owner_mismatch';
      end if;
      v_contact := v_lead.contact_id;
    end if;
  elsif v_contact is null then
    -- Existing Production allowance trigger is authoritative; QA may not have
    -- that trigger, so also enforce the owner allowance within this lock.
    -- Server verifies the live owner/allowance; the conservative fallback is
    -- for explicitly bound synthetic QA only, not an inferred live owner.
    select contacts_limit into v_limit from public.contact_allowance_overrides
      where owner_id=p_owner and enabled and identity_verified_at<=v_now for update;
    if not found then v_limit := 1000; end if;
    select count(*) into v_used from public.contacts where owner_id=p_owner;
    if v_used>=v_limit then raise exception using errcode='P0001',message='contact_allowance_exceeded'; end if;

    -- Schema permits the honest absence of a phone; no fictional number.
    insert into public.contacts(owner_id,first_name,last_name,phone,email,type,source,dnc,notes)
      values(p_owner,case when v_name='' then 'Kit requester' else split_part(v_name,' ',1) end,
        nullif(btrim(substr(v_name,length(split_part(v_name,' ',1))+1)),''),
        '',v_email,'Cold Lead','MyARI 2027 Realtor Business Accelerator',false,
        'Requested the complimentary kit; no phone or generic messaging consent provided.')
      returning id into v_contact;
    v_new_contact := true;
  end if;
  if v_new_contact then
    insert into public.consent_records(owner_id,contact_id,status,source,notes)
      values(p_owner,v_contact,'Unknown','MyARI 2027 Realtor Business Accelerator',
      'Resource request only; any optional email marketing permission is recorded separately.');
  end if;

  if v_lead.id is null then
    insert into public.accelerator_leads(owner_id,email,name,contact_id,marketing_state,confirm_hash,confirm_expires_at,pending_request_id,suppressed_at,suppression_reason,unsub_hash)
      values(p_owner,v_email,v_name,v_contact,
        case when v_crm_suppressed then 'suppressed' when p_marketing then 'pending' else 'not_requested' end,
        case when p_marketing and not v_crm_suppressed then p_confirm_hash else null end,
        case when p_marketing and not v_crm_suppressed then v_now+interval '48 hours' else null end,
        case when p_marketing and not v_crm_suppressed then p_request else null end,
        case when v_crm_suppressed then v_now else null end,
        case when v_crm_suppressed then 'crm_opt_out' else null end,
        p_unsub_hash) returning * into v_lead;
  elsif v_crm_suppressed or v_lead.provider_blocked then
    update public.accelerator_leads set marketing_state='suppressed',confirm_hash=null,confirm_expires_at=null,pending_request_id=null,
      suppressed_at=coalesce(suppressed_at,v_now),
      suppression_reason=coalesce(suppression_reason,case when v_crm_suppressed then 'crm_opt_out' else 'provider_blocked' end),
      contact_id=v_contact,updated_at=v_now where id=v_lead.id returning * into v_lead;
  elsif p_marketing and v_lead.marketing_state in ('not_requested','pending') then
    update public.accelerator_leads set marketing_state='pending',confirm_hash=p_confirm_hash,
      confirm_expires_at=v_now+interval '48 hours',pending_request_id=p_request,contact_id=v_contact,updated_at=v_now
      where id=v_lead.id returning * into v_lead;
  elsif v_contact is distinct from v_lead.contact_id then
    update public.accelerator_leads set contact_id=v_contact,updated_at=v_now where id=v_lead.id returning * into v_lead;
  end if;
  -- An unchecked box on later kit requests does not overwrite an earlier
  -- explicit confirmation. Unsubscribes and provider blocks never clear.

  v_send := not v_lead.provider_blocked and not v_crm_suppressed;
  insert into public.accelerator_requests(request_id,lead_id,owner_id,marketing_requested,consent_version,attribution,digest,delivery_status)
    values(p_request,v_lead.id,p_owner,p_marketing,p_version,p_attribution,p_digest,
      case when v_send then 'pending' else 'blocked' end) returning * into v_req;
  return jsonb_build_object('send',v_send,'receiptId',v_req.request_id,'alreadyAccepted',false,
    'includeConfirmation',v_send and p_marketing and v_lead.marketing_state='pending'
      and coalesce(v_lead.pending_request_id=p_request and v_lead.confirm_hash=p_confirm_hash and v_lead.confirm_expires_at>v_now,false),
    'leadId',v_lead.id);
end $$;

create function public.accelerator_record(p_owner text,p_request uuid,p_provider text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.accelerator_requests%rowtype;
begin
  if p_provider is null or length(p_provider) not between 1 and 200 or p_provider<>btrim(p_provider)
  then raise exception using errcode='22023',message='invalid_provider_reference'; end if;
  select * into r from public.accelerator_requests where owner_id=p_owner and request_id=p_request for update;
  if not found then raise exception using errcode='22023',message='request_not_found'; end if;
  if r.provider_message_id is not null and r.provider_message_id<>p_provider then
    raise exception using errcode='22023',message='provider_reference_conflict';
  end if;
  if r.provider_message_id is null then
    if r.delivery_status<>'pending' then raise exception using errcode='22023',message='request_not_dispatchable'; end if;
    update public.accelerator_requests set provider_message_id=p_provider,delivery_status='accepted' where request_id=p_request;
  end if;
  return jsonb_build_object('ok',true,'receiptId',p_request,'accepted',true);
end $$;

create function public.accelerator_preference(p_owner text,p_hash text,p_action text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  l public.accelerator_leads%rowtype;
  v_crm_suppressed boolean := false;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_action is null or p_action not in ('confirm','unsubscribe')
    then return jsonb_build_object('ok',false,'status','invalid'); end if;
  if p_action='unsubscribe' then
    select * into l from public.accelerator_leads where owner_id=p_owner and unsub_hash=p_hash for update;
    if not found then return jsonb_build_object('ok',false,'status','invalid'); end if;
    update public.accelerator_leads set marketing_state='suppressed',confirm_hash=null,confirm_expires_at=null,pending_request_id=null,
      suppressed_at=coalesce(suppressed_at,clock_timestamp()),suppression_reason=coalesce(suppression_reason,'unsubscribe'),
      updated_at=clock_timestamp() where id=l.id;
    return jsonb_build_object('ok',true,'status','suppressed');
  end if;
  select * into l from public.accelerator_leads where owner_id=p_owner and confirm_hash=p_hash for update;
  if not found then return jsonb_build_object('ok',false,'status','invalid'); end if;
  if l.marketing_state<>'pending' or l.provider_blocked or l.confirm_expires_at<=clock_timestamp()
    or not exists(select 1 from public.accelerator_requests r where r.request_id=l.pending_request_id
      and r.lead_id=l.id and r.owner_id=p_owner and r.marketing_requested and r.provider_message_id is not null)
    then return jsonb_build_object('ok',false,'status','invalid'); end if;
  select coalesce(bool_or(dnc or opt_out_requested),false) into v_crm_suppressed
    from public.contacts where owner_id=l.owner_id and lower(btrim(email))=l.email;
  if v_crm_suppressed then
    update public.accelerator_leads set marketing_state='suppressed',confirm_hash=null,confirm_expires_at=null,pending_request_id=null,
      suppressed_at=coalesce(suppressed_at,clock_timestamp()),suppression_reason=coalesce(suppression_reason,'crm_opt_out'),
      updated_at=clock_timestamp() where id=l.id;
    return jsonb_build_object('ok',false,'status','suppressed');
  end if;
  update public.accelerator_leads set marketing_state='confirmed',confirmed_at=clock_timestamp(),confirmed_request_id=pending_request_id,
    confirm_hash=null,confirm_expires_at=null,pending_request_id=null,updated_at=clock_timestamp() where id=l.id;
  return jsonb_build_object('ok',true,'status','confirmed');
end $$;

-- Only call after exact raw-body provider signature verification at HTTP layer.
create function public.accelerator_provider_event(p_owner text,p_event text,p_provider text,p_type text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  r public.accelerator_requests%rowtype;
  e public.accelerator_events%rowtype;
  v_type text := regexp_replace(lower(btrim(p_type)),'^email[.]','');
  v_inserted integer;
begin
  if p_event is null or length(p_event) not between 1 and 200 or p_provider is null
    or length(p_provider) not between 1 and 200 or v_type is null or v_type !~ '^[a-z_]{1,80}$'
    then raise exception using errcode='22023',message='invalid_provider_event'; end if;
  select * into r from public.accelerator_requests where owner_id=p_owner and provider_message_id=p_provider for update;
  if not found then return jsonb_build_object('ok',false,'matched',false,'retry',true,'duplicate',false); end if;
  -- Recording and suppression happen in one transaction. A callback arriving
  -- before the provider reference is recorded can retry without losing receipt.
  insert into public.accelerator_events(provider_event_id,provider_message_id,event_type)
    values(p_event,p_provider,v_type) on conflict(provider_event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted=0 then
    select * into strict e from public.accelerator_events where provider_event_id=p_event;
    if e.provider_message_id<>p_provider or e.event_type<>v_type then
      raise exception using errcode='22023',message='provider_event_conflict';
    end if;
    return jsonb_build_object('ok',true,'matched',true,'retry',false,'duplicate',true);
  end if;

  if v_type in ('bounced','complained') then
    update public.accelerator_leads set provider_blocked=true,marketing_state='suppressed',
      confirm_hash=null,confirm_expires_at=null,pending_request_id=null,
      suppressed_at=coalesce(suppressed_at,clock_timestamp()),
      suppression_reason=coalesce(suppression_reason,case when v_type='complained' then 'provider_complaint' else 'provider_bounce' end),
      updated_at=clock_timestamp()
      where id=r.lead_id and owner_id=r.owner_id;
    update public.accelerator_requests
      set delivery_status=case when delivery_status='complained' or v_type='complained' then 'complained' else 'bounced' end
      where request_id=r.request_id;
  elsif v_type='delivered' then
    update public.accelerator_requests set delivery_status='delivered'
      where request_id=r.request_id and delivery_status in ('accepted','failed');
  elsif v_type='failed' then
    update public.accelerator_requests set delivery_status='failed'
      where request_id=r.request_id and delivery_status='accepted';
  end if;
  return jsonb_build_object('ok',true,'matched',true,'retry',false,'duplicate',false);
end $$;

revoke all on function
  public.accelerator_begin(text,uuid,text,text,boolean,text,jsonb,text,text,text),
  public.accelerator_record(text,uuid,text),
  public.accelerator_preference(text,text,text),
  public.accelerator_provider_event(text,text,text,text)
from public,anon,authenticated;
grant execute on function
  public.accelerator_begin(text,uuid,text,text,boolean,text,jsonb,text,text,text),
  public.accelerator_record(text,uuid,text),
  public.accelerator_preference(text,text,text),
  public.accelerator_provider_event(text,text,text,text)
to service_role;
commit;
