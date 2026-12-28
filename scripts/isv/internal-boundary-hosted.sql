-- Actual hosted staging PostgreSQL only. Synthetic grants/prices/usage are rolled back.
begin;
set local role service_role;
do $$
declare a text='user_3K3RSKGuUrGj35waMWovWke7S9K';b text='user_3LbCsPoH76YvWJhXwzhHPzltnoR';o text;p jsonb;s jsonb;r jsonb;
begin
 foreach o in array array[a,b] loop
  if public.internal_account_status(o) is not null then raise exception 'STOP: existing internal policy';end if;
  perform public.internal_account_policy_change(a,o,0,true,'{"sms":10000,"email":10000,"voicemail":10000,"ai":10000}',100000000,'SYNTHETIC staging $100 boundary test; rolled back');
  select metadata into p from audit_logs where owner_id=o and entity_type='internal_account_access' and action='INTERNAL_ACCOUNT_POLICY';
  p=p||jsonb_build_object('version',2,'spendingApproved',true,'legacyExposureVerified',true,'legacyUncertainMicros',0,'baselineDay',to_char(now() at time zone 'UTC','YYYY-MM-DD'),'baselineMonth',to_char(now() at time zone 'UTC','YYYY-MM'),'openingBudgetMicros',0,'dailyOpening','{"sms":0,"email":0,"voicemail":0,"ai":0}'::jsonb,'rates',jsonb_build_object('sms',jsonb_build_object('maxUnitMicros',10000,'verifiedReference','SYNTHETIC ONLY NO PROVIDER','expiresAt',now()+interval '1 hour','currency','USD','costBasis','verified-all-variable-fees-ceiling','coversAllVariableFees',true,'contracts',jsonb_build_array('SYNTHETIC-sms'))));
  insert into audit_logs(owner_id,action,entity_type,metadata) values(o,'INTERNAL_ACCOUNT_POLICY','internal_account_access',p);
 end loop;
 begin perform public.internal_account_reserve_boundary(a,'sms','bad',1,repeat('a',64),'not-priced');raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_COST_CONTRACT_UNVERIFIED' then raise;end if;end;
 r=public.internal_account_reserve_boundary(a,'sms','hundred-limit',10000,repeat('a',64),'SYNTHETIC-sms');
 if r->>'fresh'<>'true' then raise exception 'No fresh reservation';end if;
 perform public.internal_account_settle(a,(r->>'id')::uuid,'unknown');
 if public.internal_account_status(a)->>'heldBudgetMicros'<>'100000000' then raise exception 'Wrong $100 exposure';end if;
 begin perform public.internal_account_reserve_boundary(a,'sms','over-limit',1,repeat('a',64),'SYNTHETIC-sms');raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_SPEND_LIMIT' then raise;end if;end;
 if public.internal_account_reserve_boundary(a,'sms','hundred-limit',10000,repeat('a',64),'SYNTHETIC-sms')->>'fresh'<>'false' then raise exception 'Duplicate submitted';end if;
 if public.internal_account_status(b)->>'heldBudgetMicros'<>'0' then raise exception 'Budget pooled across owners';end if;
 perform public.internal_account_reserve_boundary(b,'sms','independent',1,repeat('a',64),'SYNTHETIC-sms');
end $$;
reset role;
select 'PASS' result,'Actual hosted scoped-price boundary, independent $100 budgets, cutoff, duplicates and unknown holds; zero provider calls' scope;
rollback;
