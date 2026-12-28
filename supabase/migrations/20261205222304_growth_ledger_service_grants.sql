-- Additive permission repair. Original 20261205163824 migration remains unchanged.
-- Supabase may grant ALL to service_role through creator default privileges.
-- Clear inherited direct grants before restoring only the ledger operations required.
begin;
revoke all on public.business_growth_records,
 public.business_growth_versions,public.business_growth_receipts
 from public,anon,authenticated,service_role;
grant select,insert,update on public.business_growth_records to service_role;
grant select,insert on public.business_growth_versions,public.business_growth_receipts to service_role;
commit;
