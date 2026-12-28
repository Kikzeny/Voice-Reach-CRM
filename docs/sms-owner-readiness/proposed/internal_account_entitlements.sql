-- PROPOSED. Existing audit infrastructure only; no existing data, billing or grants modified.
-- No policies/rates are seeded by this migration. All functions are service-role only.
begin;
create index internal_account_audit_lookup on public.audit_logs(owner_id,action,created_at desc) where entity_type='internal_account_access';
create function public.internal_account_status(p_owner text) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare p jsonb; used_cost bigint; held_cost bigint; d jsonb; month_start timestamptz=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'; day_start timestamptz=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 if p_owner not in ('user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR') or p_owner is null then return null;end if;
 select metadata into p from public.audit_logs where owner_id=p_owner and action='INTERNAL_ACCOUNT_POLICY' and entity_type='internal_account_access' order by (metadata->>'version')::integer desc,created_at desc,id desc limit 1;
 if p is null then return null;end if;
 select coalesce(sum((r.metadata->>'costMicros')::bigint) filter(where s.metadata->>'outcome'='committed'),0),coalesce(sum((r.metadata->>'costMicros')::bigint) filter(where coalesce(s.metadata->>'outcome','unknown') not in ('committed','released')),0)
 into used_cost,held_cost from public.audit_logs r left join public.audit_logs s on s.id=(md5('internal:settle:'||r.id::text))::uuid and s.owner_id=p_owner and s.action='INTERNAL_USAGE_SETTLED'
 where r.owner_id=p_owner and r.action='INTERNAL_USAGE_RESERVED' and r.entity_type='internal_account_access' and r.created_at>=month_start;
 select coalesce(jsonb_object_agg(kind,n),'{}') into d from (select r.metadata->>'kind' kind,sum((r.metadata->>'units')::bigint) n from public.audit_logs r left join public.audit_logs s on s.id=(md5('internal:settle:'||r.id::text))::uuid and s.owner_id=p_owner and s.action='INTERNAL_USAGE_SETTLED'
 where r.owner_id=p_owner and r.action='INTERNAL_USAGE_RESERVED' and r.entity_type='internal_account_access' and r.created_at>=day_start and coalesce(s.metadata->>'outcome','unknown')<>'released' group by r.metadata->>'kind') x;
 return jsonb_build_object('ownerId',p_owner,'enabled',p->'enabled','version',p->'version','classification','Internal — permanent complimentary access','expiresAt',null,'dailyLimits',p->'dailyLimits','monthlyNumericalLimits',null,'monthlyBudgetMicros',p->'monthlyBudgetMicros','spendingApproved',coalesce((p->>'spendingApproved')::boolean,false),'usedBudgetMicros',used_cost,'heldBudgetMicros',held_cost,'openingBudgetMicros',coalesce((p->>'openingBudgetMicros')::bigint,0),'dailyUsed',d,'dailyOpening',coalesce(p->'dailyOpening','{}'),'monthStart',month_start,'dayStart',day_start,'openingBalancesVerified',(p->>'baselineMonth'=to_char(now() at time zone 'UTC','YYYY-MM') and p->>'baselineDay'=to_char(now() at time zone 'UTC','YYYY-MM-DD') and p->>'openingBudgetMicros' is not null and p->'dailyOpening' is not null),'warningPercentages',jsonb_build_array(75,90),'costLabel','Conservative budget allocations, not a provider invoice','providerActivationEnabled',false);
end $$;
create function public.internal_account_policy_change(p_actor text,p_owner text,p_expected integer,p_enabled boolean,p_daily jsonb,p_budget bigint,p_reason text) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare latest jsonb; v integer; k text; v_id uuid; m jsonb;
begin
 if p_actor is distinct from 'user_3K3RSKGuUrGj35waMWovWke7S9K' or p_owner is null or p_owner not in ('user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR') then raise exception 'INTERNAL_FORBIDDEN';end if;
 if p_expected is null or p_expected<0 or p_enabled is null or p_budget is null or p_budget<0 or p_budget>10000000000 or p_daily is null or jsonb_typeof(p_daily)<>'object' or length(coalesce(p_reason,''))<10 or length(p_reason)>500 then raise exception 'INTERNAL_INVALID';end if;
 if (select count(*) from jsonb_object_keys(p_daily))<>4 then raise exception 'INTERNAL_INVALID';end if;
 foreach k in array array['sms','email','voicemail','ai'] loop
  if not p_daily?k or jsonb_typeof(p_daily->k)<>'number' or (p_daily->>k)!~'^[0-9]+$' or (p_daily->>k)::numeric>1000000 then raise exception 'INTERNAL_INVALID';end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended('internal:'||p_owner,0));
 select metadata into latest from public.audit_logs where owner_id=p_owner and action='INTERNAL_ACCOUNT_POLICY' and entity_type='internal_account_access' order by (metadata->>'version')::integer desc,created_at desc,id desc limit 1;
 v=coalesce((latest->>'version')::integer,0);if v<>p_expected then raise exception 'INTERNAL_POLICY_CONFLICT';end if;
 v_id=(md5('internal:policy:'||p_owner||':'||(v+1)::text))::uuid;
 -- Changes invalidate all spending approval/rate/baseline evidence; access itself has no expiry.
 m=jsonb_build_object('version',v+1,'enabled',p_enabled,'dailyLimits',p_daily,'monthlyBudgetMicros',p_budget,'spendingApproved',false,'actor',p_actor,'reason',p_reason,'previousVersion',v,'expiresAt',null);
 insert into public.audit_logs(id,owner_id,action,entity_type,entity_id,metadata) values(v_id,p_owner,'INTERNAL_ACCOUNT_POLICY','internal_account_access',v_id,m);
 return public.internal_account_status(p_owner);
end $$;
create function public.internal_account_reserve(p_owner text,p_kind text,p_key text,p_units integer,p_fingerprint text) returns jsonb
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
 if quote is null or coalesce(quote->>'verifiedReference','')='' or (quote->>'expiresAt')::timestamptz<=now() or quote->>'expiresAt' is null or p->>'baselineMonth'<>to_char(now() at time zone 'UTC','YYYY-MM') or p->>'baselineMonth' is null or (p->>'openingBudgetMicros') is null or p->'dailyOpening' is null or p->>'baselineDay' is distinct from to_char(now() at time zone 'UTC','YYYY-MM-DD') then raise exception 'INTERNAL_RATE_OR_BASELINE_UNVERIFIED';end if;
 rate=(quote->>'maxUnitMicros')::bigint;if rate is null or rate<=0 then raise exception 'INTERNAL_RATE_UNVERIFIED';end if;
 cost=rate*p_units;st=public.internal_account_status(p_owner);
 -- Spending cap takes priority over the numerical allowance. No monthly numerical quota.
 if coalesce((p->>'openingBudgetMicros')::bigint,-1)<0 or (st->>'usedBudgetMicros')::bigint+(st->>'heldBudgetMicros')::bigint+(p->>'openingBudgetMicros')::bigint+cost>(p->>'monthlyBudgetMicros')::bigint then raise exception 'INTERNAL_SPEND_LIMIT';end if;
 if coalesce((p->'dailyOpening'->>p_kind)::bigint,-1)<0 or coalesce((st->'dailyUsed'->>p_kind)::bigint,0)+(p->'dailyOpening'->>p_kind)::bigint+p_units>(p->'dailyLimits'->>p_kind)::bigint then raise exception 'INTERNAL_DAILY_LIMIT';end if;
 insert into public.audit_logs(id,owner_id,action,entity_type,entity_id,metadata) values(v_id,p_owner,'INTERNAL_USAGE_RESERVED','internal_account_access',v_id,jsonb_build_object('kind',p_kind,'units',p_units,'costMicros',cost,'fingerprint',p_fingerprint,'policyVersion',p->'version','quoteReference',quote->>'verifiedReference','operationKey',p_key));
 return jsonb_build_object('fresh',true,'id',v_id,'maxCostMicros',cost);
end $$;
create function public.internal_account_settle(p_owner text,p_reservation uuid,p_outcome text) returns boolean
language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.audit_logs; v_id uuid; prior jsonb;
begin
 if p_owner is null or p_owner not in ('user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR') or p_outcome is null or p_outcome not in ('committed','released','unknown') then raise exception 'INTERNAL_FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended('internal:'||p_owner,0));
 select * into r from public.audit_logs where owner_id=p_owner and id=p_reservation and action='INTERNAL_USAGE_RESERVED' and entity_type='internal_account_access';if not found then raise exception 'INTERNAL_NOT_FOUND';end if;
 v_id=(md5('internal:settle:'||p_reservation::text))::uuid;
 select metadata into prior from public.audit_logs where owner_id=p_owner and id=v_id and action='INTERNAL_USAGE_SETTLED';
 if prior is not null then if prior->>'outcome'<>p_outcome then raise exception 'INTERNAL_OUTCOME_REVIEW_REQUIRED';end if;return false;end if;
 insert into public.audit_logs(id,owner_id,action,entity_type,entity_id,metadata) values(v_id,p_owner,'INTERNAL_USAGE_SETTLED','internal_account_access',p_reservation,jsonb_build_object('outcome',p_outcome,'reservationId',p_reservation));return true;
end $$;
create function public.internal_account_history_guard() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if old.entity_type='internal_account_access' then raise exception 'INTERNAL_HISTORY_IMMUTABLE';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger internal_account_history_immutable before update or delete on public.audit_logs for each row execute function public.internal_account_history_guard();
revoke all on function public.internal_account_history_guard() from public,anon,authenticated;
grant execute on function public.internal_account_history_guard() to service_role;
revoke all on function public.internal_account_status(text),public.internal_account_policy_change(text,text,integer,boolean,jsonb,bigint,text),public.internal_account_reserve(text,text,text,integer,text),public.internal_account_settle(text,uuid,text) from public,anon,authenticated;
grant execute on function public.internal_account_status(text),public.internal_account_policy_change(text,text,integer,boolean,jsonb,bigint,text),public.internal_account_reserve(text,text,text,integer,text),public.internal_account_settle(text,uuid,text) to service_role;
commit;
