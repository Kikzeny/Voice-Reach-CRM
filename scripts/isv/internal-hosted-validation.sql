-- Staging-only, synthetic policies/usage rolled back; zero provider calls.
begin;
set local role service_role;
do $$
declare a text='user_3K3RSKGuUrGj35waMWovWke7S9K';b text='user_3LbCsPoH76YvWJhXwzhHPzltnoR';d jsonb='{"sms":10000,"email":10000,"voicemail":10000,"ai":10000}';s jsonb;r jsonb;q jsonb;v_id uuid;k text;
begin
 if public.internal_account_status(a) is not null or public.internal_account_status(b) is not null then raise exception 'Existing policy: do not overwrite';end if;
 if public.internal_account_status('ordinary-subscriber') is not null then raise exception 'Identity leak';end if;
 perform public.internal_account_policy_change(a,a,0,true,d,50000000,'SYNTHETIC STAGING acceptance; transaction rolls back');
 perform public.internal_account_policy_change(a,b,0,true,d,50000000,'SYNTHETIC STAGING acceptance; transaction rolls back');
 s=public.internal_account_status(a);
 if s->>'expiresAt' is not null or s->>'monthlyNumericalLimits' is not null or s->>'spendingApproved'<>'false' or s->>'providerActivationEnabled'<>'false' then raise exception 'Unsafe defaults';end if;
 begin perform public.internal_account_policy_change(b,a,1,true,d,50000000,'SYNTHETIC unauthorized change');raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_FORBIDDEN' then raise;end if;end;
 begin perform public.internal_account_policy_change(a,a,0,true,d,50000000,'SYNTHETIC version conflict');raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_POLICY_CONFLICT' then raise;end if;end;
 begin perform public.internal_account_reserve(a,'sms','no-approval',1,repeat('a',64));raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_SPENDING_NOT_APPROVED' then raise;end if;end;
 -- Synthetic quote and zero baseline valid only for this rollback transaction.
 select metadata into q from public.audit_logs where owner_id=a and action='INTERNAL_ACCOUNT_POLICY' and entity_type='internal_account_access';
 q=q||jsonb_build_object('version',2,'spendingApproved',true,'baselineMonth',to_char(now() at time zone 'UTC','YYYY-MM'),'baselineDay',to_char(now() at time zone 'UTC','YYYY-MM-DD'),'openingBudgetMicros',0,'dailyOpening','{"sms":0,"email":0,"voicemail":0,"ai":0}'::jsonb,'rates',jsonb_build_object('sms',jsonb_build_object('maxUnitMicros',100,'verifiedReference','SYNTHETIC-NOT-FOR-PRODUCTION','expiresAt',now()+interval '1 hour')));
 insert into public.audit_logs(owner_id,action,entity_type,metadata) values(a,'INTERNAL_ACCOUNT_POLICY','internal_account_access',q);
 r=public.internal_account_reserve(a,'sms','hosted-one',10000,repeat('a',64));v_id=(r->>'id')::uuid;
 if r->>'fresh'<>'true' or (public.internal_account_reserve(a,'sms','hosted-one',10000,repeat('a',64))->>'fresh')<>'false' then raise exception 'Duplicate protection';end if;
 begin perform public.internal_account_reserve(a,'sms','hosted-one',9999,repeat('a',64));raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_OPERATION_CONFLICT' then raise;end if;end;
 begin perform public.internal_account_reserve(a,'sms','hosted-two',1,repeat('a',64));raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_DAILY_LIMIT' then raise;end if;end;
 if public.internal_account_status(b)->>'heldBudgetMicros'<>'0' then raise exception 'Tenant contamination';end if;
 begin perform public.internal_account_settle(b,v_id,'released');raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_NOT_FOUND' then raise;end if;end;
 perform public.internal_account_settle(a,v_id,'unknown');
 begin perform public.internal_account_settle(a,v_id,'released');raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_OUTCOME_REVIEW_REQUIRED' then raise;end if;end;
 if public.internal_account_status(a)->>'heldBudgetMicros'<>'1000000' then raise exception 'Unknown allocation lost';end if;
 begin update public.audit_logs set metadata='{}' where owner_id=a and entity_type='internal_account_access';raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_HISTORY_IMMUTABLE' then raise;end if;end;
 begin delete from public.audit_logs where owner_id=a and entity_type='internal_account_access';raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_HISTORY_IMMUTABLE' then raise;end if;end;
 perform public.internal_account_policy_change(a,a,2,true,d,500000,'SYNTHETIC spending priority test');
 select metadata into q from public.audit_logs where owner_id=a and action='INTERNAL_ACCOUNT_POLICY' order by (metadata->>'version')::int desc limit 1;
 q=q||jsonb_build_object('version',4,'spendingApproved',true,'baselineMonth',to_char(now() at time zone 'UTC','YYYY-MM'),'baselineDay',to_char(now() at time zone 'UTC','YYYY-MM-DD'),'openingBudgetMicros',0,'dailyOpening','{"sms":0,"email":0,"voicemail":0,"ai":0}'::jsonb,'rates',jsonb_build_object('sms',jsonb_build_object('maxUnitMicros',100,'verifiedReference','SYNTHETIC-NOT-FOR-PRODUCTION','expiresAt',now()+interval '1 hour')));
 insert into public.audit_logs(owner_id,action,entity_type,metadata) values(a,'INTERNAL_ACCOUNT_POLICY','internal_account_access',q);
 begin perform public.internal_account_reserve(a,'sms','spend-first',10001,repeat('a',64));raise exception 'TEST_FAILED';exception when others then if sqlerrm<>'INTERNAL_SPEND_LIMIT' then raise;end if;end;
end $$;
reset role;
select 'PASS' hosted_result, 'Policies, usage and synthetic rate evidence rolled back; zero provider calls' scope;
rollback;
