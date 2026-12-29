-- Stripe billing receipts are private, minimal and committed atomically with the projection.
-- Apply to isolated QA first. Production requires separate approval and rollback review.
begin;
create table if not exists public.stripe_billing_webhook_receipts (
  event_id text primary key,
  owner_id text not null,
  event_type text not null,
  event_created bigint not null,
  outcome text not null check (outcome in ('applied','stale')),
  received_at timestamptz not null default now()
);
create index if not exists stripe_billing_receipts_owner_created
  on public.stripe_billing_webhook_receipts(owner_id,event_created desc);
alter table public.stripe_billing_webhook_receipts enable row level security;
revoke all on public.stripe_billing_webhook_receipts from public,anon,authenticated;
grant select,insert on public.stripe_billing_webhook_receipts to service_role;

create or replace function public.apply_stripe_billing_event(
  p_event_id text,p_event_type text,p_event_created bigint,p_owner text,
  p_customer text,p_billing jsonb,p_defaults jsonb
) returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  prior_owner text; prior_customer text; latest_settings jsonb; next_settings jsonb;
  last_applied bigint;
begin
  if coalesce(p_event_id,'') !~ '^evt_[A-Za-z0-9_]+$'
    or coalesce(p_customer,'') !~ '^cus_[A-Za-z0-9_]+$'
    or coalesce(p_owner,'') = '' or p_event_created is null or p_event_created <= 0
    or p_event_type is null or p_event_type not in ('checkout.session.completed','customer.subscription.created',
      'customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed')
    or p_billing is null or jsonb_typeof(p_billing) <> 'object'
    or p_defaults is null or jsonb_typeof(p_defaults) <> 'object'
    or coalesce(p_billing->>'planId','') not in ('starter','growth','pro')
    or coalesce(p_billing->>'subscriptionStatus','') not in ('active','trialing','canceled')
    or jsonb_typeof(p_billing->'monthlyPrice') is distinct from 'number'
    or jsonb_typeof(p_billing->'voiceMinutesLimit') is distinct from 'number'
  then raise exception 'STRIPE_EVENT_INVALID'; end if;
  -- Lock the event AND owner: same event and concurrent profile edits cannot double-commit.
  perform pg_advisory_xact_lock(hashtextextended('stripe-event:'||p_event_id,0));
  select owner_id into prior_owner from stripe_billing_webhook_receipts where event_id=p_event_id;
  if found then
    if prior_owner <> p_owner then raise exception 'STRIPE_EVENT_OWNER_CONFLICT'; end if;
    return 'duplicate';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('settings:'||p_owner,0));
  select metadata->>'customerId' into prior_customer from audit_logs
    where owner_id=p_owner and entity_type='billing' and action='STRIPE_CUSTOMER'
    order by created_at desc,id desc limit 1;
  if prior_customer is not null and prior_customer <> p_customer then
    raise exception 'STRIPE_CUSTOMER_CONFLICT';
  end if;
  select max(event_created) into last_applied from stripe_billing_webhook_receipts
    where owner_id=p_owner and outcome='applied';
  if last_applied is not null and p_event_created < last_applied then
    insert into stripe_billing_webhook_receipts(event_id,owner_id,event_type,event_created,outcome)
      values(p_event_id,p_owner,p_event_type,p_event_created,'stale');
    return 'stale';
  end if;
  select metadata->'settings' into latest_settings from audit_logs
    where owner_id=p_owner and entity_type='user_settings' and action='SETTINGS_SAVED'
    order by created_at desc,id desc limit 1;
  next_settings := coalesce(latest_settings,p_defaults);
  -- Retain current usage and every nonbilling preference, including the owner/team roster.
  next_settings := jsonb_set(next_settings,'{billing}',p_billing ||
    jsonb_build_object('voiceMinutesUsed',coalesce(next_settings#>'{billing,voiceMinutesUsed}','0'::jsonb)),true);
  next_settings := jsonb_set(next_settings,'{updatedAt}',
    to_jsonb(to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),true);
  if prior_customer is null then
    insert into audit_logs(owner_id,action,entity_type,metadata)
      values(p_owner,'STRIPE_CUSTOMER','billing',jsonb_build_object('customerId',p_customer));
  end if;
  insert into audit_logs(owner_id,action,entity_type,metadata)
    values(p_owner,'SETTINGS_SAVED','user_settings',jsonb_build_object('settings',next_settings,'source','stripe'));
  insert into stripe_billing_webhook_receipts(event_id,owner_id,event_type,event_created,outcome)
    values(p_event_id,p_owner,p_event_type,p_event_created,'applied');
  return 'applied';
end $$;
revoke all on function public.apply_stripe_billing_event(text,text,bigint,text,text,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.apply_stripe_billing_event(text,text,bigint,text,text,jsonb,jsonb)
  to service_role;
commit;
