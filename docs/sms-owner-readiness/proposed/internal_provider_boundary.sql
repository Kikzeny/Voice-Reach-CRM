-- STAGING IMPLEMENTATION / PRODUCTION PROPOSAL. No quote or grant rows are installed.
begin;
create or replace function public.internal_account_status(p_owner text) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p jsonb; used_cost bigint; held_cost bigint; d jsonb; month_start timestamptz=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'; day_start timestamptz=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 if p_owner not in ('user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR') or p_owner is null then return null;end if;
 select metadata into p from public.audit_logs where owner_id=p_owner and action='INTERNAL_ACCOUNT_POLICY' and entity_type='internal_account_access' order by (metadata->>'version')::integer desc,created_at desc,id desc limit 1;
 if p is null then return null;end if;
 select coalesce(sum((r.metadata->>'costMicros')::bigint) filter(where s.metadata->>'outcome'='committed'),0),coalesce(sum((r.metadata->>'costMicros')::bigint) filter(where coalesce(s.metadata->>'outcome','unknown') not in ('committed','released')),0)
 into used_cost,held_cost from public.audit_logs r left join public.audit_logs s on s.id=(md5('internal:settle:'||r.id::text))::uuid and s.owner_id=p_owner and s.action='INTERNAL_USAGE_SETTLED'
 where r.owner_id=p_owner and r.action='INTERNAL_USAGE_RESERVED' and r.entity_type='internal_account_access' and (r.created_at>=month_start or coalesce(s.metadata->>'outcome','unknown') not in ('committed','released'));
 select coalesce(jsonb_object_agg(kind,n),'{}') into d from (select r.metadata->>'kind' kind,sum((r.metadata->>'units')::bigint) n from public.audit_logs r left join public.audit_logs s on s.id=(md5('internal:settle:'||r.id::text))::uuid and s.owner_id=p_owner and s.action='INTERNAL_USAGE_SETTLED'
 where r.owner_id=p_owner and r.action='INTERNAL_USAGE_RESERVED' and r.entity_type='internal_account_access' and r.created_at>=day_start and coalesce(s.metadata->>'outcome','unknown')<>'released' group by r.metadata->>'kind') x;
 held_cost=held_cost+coalesce((p->>'legacyUncertainMicros')::bigint,0);
 return jsonb_build_object('ownerId',p_owner,'enabled',p->'enabled','version',p->'version','classification','Internal — permanent complimentary access','expiresAt',null,'dailyLimits',p->'dailyLimits','monthlyNumericalLimits',null,'monthlyBudgetMicros',p->'monthlyBudgetMicros','spendingApproved',coalesce((p->>'spendingApproved')::boolean,false),'usedBudgetMicros',used_cost,'heldBudgetMicros',held_cost,'openingBudgetMicros',case when p->>'baselineMonth'=to_char(now() at time zone 'UTC','YYYY-MM') then coalesce((p->>'openingBudgetMicros')::bigint,0) else 0 end,'dailyUsed',d,'dailyOpening',case when p->>'baselineDay'=to_char(now() at time zone 'UTC','YYYY-MM-DD') then coalesce(p->'dailyOpening','{}') else '{"sms":0,"email":0,"voicemail":0,"ai":0}'::jsonb end,'monthStart',month_start,'dayStart',day_start,'openingBalancesVerified',(p->>'openingBudgetMicros' is not null and p->'dailyOpening' is not null and ((p->>'baselineMonth'=to_char(now() at time zone 'UTC','YYYY-MM') and p->>'baselineDay'=to_char(now() at time zone 'UTC','YYYY-MM-DD')) or (p->>'continuousAccountingVerified'='true' and (p->>'accountingCompleteSince')::timestamptz<=now() and to_char((p->>'accountingCompleteSince')::timestamptz at time zone 'UTC','YYYY-MM-DD')=p->>'baselineDay' and left(p->>'baselineDay',7)=p->>'baselineMonth' and p->>'legacyExposureVerified'='true'))),'warningPercentages',jsonb_build_array(75,90),'costLabel','Conservative budget allocations, not a provider invoice','providerActivationEnabled',false);
end $$;
create or replace function public.internal_account_reserve(p_owner text,p_kind text,p_key text,p_units integer,p_fingerprint text) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p jsonb; st jsonb; prior jsonb; rate bigint; cost bigint; v_id uuid; quote jsonb;
begin
 if p_owner is null or p_owner not in ('user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR') then raise exception 'INTERNAL_FORBIDDEN';end if;
 if p_kind is null or p_kind not in ('sms','email','voicemail','ai') or p_key is null or length(p_key)<1 or length(p_key)>200 or p_units is null or p_units<1 or p_units>1000000 or (p_kind='ai' and p_units<>1) or coalesce(p_fingerprint,'')!~'^[0-9a-f]{64}$' then raise exception 'INTERNAL_INVALID';end if;
 perform pg_advisory_xact_lock(hashtextextended('internal:'||p_owner,0));
 v_id=(md5('internal:usage:'||p_owner||':'||p_key))::uuid;
 select metadata into prior from public.audit_logs where owner_id=p_owner and id=v_id and action='INTERNAL_USAGE_RESERVED';
 if prior is not null then
  if prior->>'kind'<>p_kind or (prior->>'units')::integer<>p_units or prior->>'fingerprint'<>p_fingerprint then raise exception 'INTERNAL_OPERATION_CONFLICT';end if;
  return jsonb_build_object('fresh',false,'id',v_id);
 end if;
 select metadata into p from public.audit_logs where owner_id=p_owner and action='INTERNAL_ACCOUNT_POLICY' and entity_type='internal_account_access' order by (metadata->>'version')::integer desc,created_at desc,id desc limit 1;
 if p is null or p->>'enabled' is distinct from 'true' or p->>'spendingApproved' is distinct from 'true' then raise exception 'INTERNAL_SPENDING_NOT_APPROVED';end if;
 quote=p->'rates'->p_kind;
 if quote is null or coalesce(quote->>'verifiedReference','')='' or (quote->>'expiresAt')::timestamptz<=now() or quote->>'expiresAt' is null or public.internal_account_status(p_owner)->>'openingBalancesVerified' is distinct from 'true' then raise exception 'INTERNAL_RATE_OR_BASELINE_UNVERIFIED';end if;
 rate=(quote->>'maxUnitMicros')::bigint;if rate is null or rate<=0 then raise exception 'INTERNAL_RATE_UNVERIFIED';end if;
 cost=rate*p_units;st=public.internal_account_status(p_owner);
 -- Spending cap takes priority over the numerical allowance. No monthly numerical quota.
 if p->>'monthlyBudgetMicros' is null or (p->>'monthlyBudgetMicros')::bigint<0 then raise exception 'INTERNAL_SPEND_LIMIT';end if;
 if coalesce((st->>'openingBudgetMicros')::bigint,-1)<0 or (st->>'usedBudgetMicros')::bigint+(st->>'heldBudgetMicros')::bigint+(st->>'openingBudgetMicros')::bigint+cost>(p->>'monthlyBudgetMicros')::bigint then raise exception 'INTERNAL_SPEND_LIMIT';end if;
 if coalesce((st->'dailyOpening'->>p_kind)::bigint,-1)<0 or coalesce((st->'dailyUsed'->>p_kind)::bigint,0)+(st->'dailyOpening'->>p_kind)::bigint+p_units>(p->'dailyLimits'->>p_kind)::bigint then raise exception 'INTERNAL_DAILY_LIMIT';end if;
 insert into public.audit_logs(id,owner_id,action,entity_type,entity_id,metadata) values(v_id,p_owner,'INTERNAL_USAGE_RESERVED','internal_account_access',v_id,jsonb_build_object('kind',p_kind,'units',p_units,'costMicros',cost,'fingerprint',p_fingerprint,'policyVersion',p->'version','quoteReference',quote->>'verifiedReference','operationKey',p_key));
 return jsonb_build_object('fresh',true,'id',v_id,'maxCostMicros',cost);
end $$;
create function public.internal_account_reserve_boundary(p_owner text,p_kind text,p_key text,p_units integer,p_fingerprint text,p_contract text) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p jsonb;q jsonb;
begin
 if p_owner is null or p_owner not in ('user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR') then raise exception 'INTERNAL_FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended('internal:'||p_owner,0));
 select metadata into p from public.audit_logs where owner_id=p_owner and action='INTERNAL_ACCOUNT_POLICY' and entity_type='internal_account_access' order by (metadata->>'version')::integer desc,created_at desc,id desc limit 1;
 q=p->'rates'->p_kind;
 if p->>'legacyExposureVerified' is distinct from 'true' or p->>'legacyUncertainMicros' is null or (p->>'legacyUncertainMicros')::bigint<0 then raise exception 'INTERNAL_LEGACY_EXPOSURE_UNVERIFIED';end if;
 if p_contract is null or length(p_contract)>300 or q->>'currency' is distinct from 'USD' or q->>'costBasis' is distinct from 'verified-all-variable-fees-ceiling' or q->>'coversAllVariableFees' is distinct from 'true' or jsonb_typeof(q->'contracts') is distinct from 'array' or not (q->'contracts'?p_contract) then raise exception 'INTERNAL_COST_CONTRACT_UNVERIFIED';end if;
 return public.internal_account_reserve(p_owner,p_kind,p_key,p_units,p_fingerprint);
end $$;
revoke all on function public.internal_account_reserve_boundary(text,text,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.internal_account_reserve_boundary(text,text,text,integer,text,text) to service_role;
commit;
