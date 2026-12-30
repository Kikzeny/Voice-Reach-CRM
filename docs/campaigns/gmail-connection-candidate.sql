-- REVIEW ONLY: apply only to isolated QA before any production approval.
-- Existing integration_connections is RLS-enabled, service-role only, unique owner/provider.
-- Extend existing provider constraint without changing any existing Dotloop row or permission.
alter table public.integration_connections drop constraint integration_connections_provider_check;
alter table public.integration_connections add constraint integration_connections_provider_check check (provider in ('dotloop','gmail'));
alter table public.integration_connections add constraint integration_connections_gmail_secure_candidate check (
  provider <> 'gmail' or (
    access_token like 'gmail1.%' and refresh_token is not null and refresh_token like 'gmail1.%'
    and expires_at is not null and account_label is not null and account_label = lower(btrim(account_label))
    and metadata->>'verified_email' = 'true' and coalesce(metadata->>'google_subject','') <> ''
    and scopes @> array['https://www.googleapis.com/auth/gmail.send']::text[]
    and scopes <@ array['openid','email','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/gmail.send']::text[]
  ) is true
);
-- No new grants or RLS policies, no change to existing data, no live transport.
