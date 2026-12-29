// Local, disposable PGlite regression runner. No network or live credentials.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let PGlite;
try { ({PGlite}=require('@electric-sql/pglite')); }
catch (error) {
  if (!process.env.PGLITE_MODULE_PATH) throw error;
  ({PGlite}=require(process.env.PGLITE_MODULE_PATH));
}
const db = new PGlite();
try {
  // Minimal production-catalog-compatible prerequisites; no contact rows;
  // SQL constraints used by the migration and tests are identical.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create table public.contacts (
      id uuid primary key default gen_random_uuid(),
      owner_id text not null, first_name text not null, last_name text,
      phone text not null, email text, type text default 'Imported Contact',
      source text, dnc boolean not null default false, notes text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      opt_out_requested boolean not null default false
    );
    create table public.consent_records (
      id uuid primary key default gen_random_uuid(), owner_id text not null,
      contact_id uuid not null references public.contacts(id) on delete cascade,
      status text not null check (status in ('Yes','No','Unknown')),
      source text, consent_date date, proof_reference text, notes text,
      created_at timestamptz not null default now()
    );
    create table public.contact_allowance_overrides (
      owner_id text primary key, contacts_limit integer not null check (contacts_limit between 1 and 1000000),
      enabled boolean not null default false, workspace_reference text not null check (length(workspace_reference)>0),
      clerk_environment text not null check (clerk_environment in ('live','test')),
      identity_verified_at timestamptz not null, approved_by text not null check(length(approved_by)>0),
      reason text not null check(length(reason)>0), revision bigint not null default 1,
      enforcement_version bigint not null default 0,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now()
    );
    alter table public.contacts enable row level security;
    alter table public.consent_records enable row level security;
    alter table public.contact_allowance_overrides enable row level security;
    revoke all on public.contacts,public.consent_records,public.contact_allowance_overrides from public,anon,authenticated;
    grant select,insert,update on public.contacts,public.consent_records,public.contact_allowance_overrides to service_role;
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261223203000_realtor_accelerator.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('./accelerator-database.test.sql',import.meta.url),'utf8'));
  const {rows}=await db.query('select (select count(*) from public.accelerator_leads) as leads,(select count(*) from public.accelerator_requests) as requests,(select count(*) from public.accelerator_events) as events,(select count(*) from public.contacts) as contacts');
  if (Object.values(rows[0]).some(v=>Number(v)!==0)) throw Error('fixture rollback incomplete');
  console.log('Accelerator database behavioral SQL regression passed in disposable PGlite, all fixture rows rolled back');
} finally { await db.close(); }
