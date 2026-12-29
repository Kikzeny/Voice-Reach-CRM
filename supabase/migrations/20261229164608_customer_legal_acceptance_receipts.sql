-- Proposed additive schema; do not execute in Production before approval.
-- Generate an actual migration through the existing Supabase migration workflow.
create table public.customer_legal_acceptance_receipts (
  owner_id text not null check (length(owner_id) between 1 and 256),
  actor_id text not null check (actor_id = owner_id),
  stage text not null check (stage in ('trial','paid','trial_and_paid')),
  bundle_hash text not null check (bundle_hash ~ '^[0-9a-f]{64}$'),
  bundle_version text not null check (length(bundle_version) between 1 and 100),
  bundle_snapshot jsonb not null check (jsonb_typeof(bundle_snapshot) = 'object'),
  method text not null check (method = 'explicit_checkbox_confirmation'),
  accepted_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, actor_id, stage, bundle_hash)
);
alter table public.customer_legal_acceptance_receipts enable row level security;
revoke all on public.customer_legal_acceptance_receipts from public, anon, authenticated, service_role;
grant select on public.customer_legal_acceptance_receipts to service_role;
grant insert (owner_id,actor_id,stage,bundle_hash,bundle_version,bundle_snapshot,method) on public.customer_legal_acceptance_receipts to service_role;
-- No update/delete, no client policies, no FK cascade. Retention and exceptional
-- lawful erasure require an independently approved restricted procedure.
