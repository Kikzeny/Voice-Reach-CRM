-- PROPOSED ONLY. Requires separate Production approval. No data mutation during installation.
-- Reuses the existing claim, locks, consent ledger, suppression checks and dispatch idempotency.
-- A shared assignment-row lock holds the checked purpose stable through the delegated claim.
begin;
create function public.isv_claim_sms_purpose(
 p_owner text,p_assignment uuid,p_contact uuid,p_phone text,p_key text,p_hash text,p_purpose text
) returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare a public.isv_sms_assignments;
begin
 if p_purpose is null or p_purpose not in ('service','marketing') then return false; end if;
 select * into a from public.isv_sms_assignments
 where owner_id=p_owner and id=p_assignment and active for share;
 if not found or a.approved_purpose is distinct from p_purpose then return false; end if;
 return public.isv_claim_sms(p_owner,p_assignment,p_contact,p_phone,p_key,p_hash,p_purpose);
end $$;
revoke all on function public.isv_claim_sms_purpose(text,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.isv_claim_sms_purpose(text,uuid,uuid,text,text,text,text) to service_role;
commit;
