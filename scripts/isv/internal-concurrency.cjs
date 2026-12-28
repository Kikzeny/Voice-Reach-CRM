const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async function internalConcurrency(sql){
 if(process.env.MYARI_ISV_POSTGRES_TEST!=='1'||process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='myari_isv_test')throw Error('Disposable loopback test database required');
 // The shared existing-schema fixture now supplies the Production-compatible audit columns.
 await sql('grant select,insert,update,delete on public.audit_logs to service_role;');
 await sql(fs.readFileSync('docs/sms-owner-readiness/proposed/internal_account_entitlements.sql','utf8'));
 await sql(fs.readFileSync('docs/sms-owner-readiness/proposed/internal_provider_boundary.sql','utf8'));
 assert.match(await sql(fs.readFileSync('scripts/isv/internal-hosted-validation.sql','utf8')),/PASS/);
 assert.match(await sql(fs.readFileSync('scripts/isv/internal-boundary-hosted.sql','utf8')),/PASS/);
 const a='user_3K3RSKGuUrGj35waMWovWke7S9K';
 await sql(`select public.internal_account_policy_change('${a}','${a}',0,true,'{"sms":10000,"email":10000,"voicemail":10000,"ai":10000}',10000,'Synthetic multi-backend reservation race');
 insert into public.audit_logs(owner_id,action,entity_type,metadata) select owner_id,action,entity_type,metadata||jsonb_build_object('version',2,'spendingApproved',true,'legacyExposureVerified',true,'legacyUncertainMicros',0,'baselineMonth',to_char(now() at time zone 'UTC','YYYY-MM'),'baselineDay',to_char(now() at time zone 'UTC','YYYY-MM-DD'),'openingBudgetMicros',0,'dailyOpening','{"sms":0,"email":0,"voicemail":0,"ai":0}'::jsonb,'rates',jsonb_build_object('sms',jsonb_build_object('maxUnitMicros',1,'verifiedReference','SYNTHETIC','expiresAt',now()+interval '1 hour','currency','USD','costBasis','verified-all-variable-fees-ceiling','coversAllVariableFees',true,'contracts',jsonb_build_array('SYNTHETIC-sms')))) from public.audit_logs where owner_id='${a}' and action='INTERNAL_ACCOUNT_POLICY';`);
 const reserve=key=>sql(`begin;set local role service_role;select public.internal_account_reserve_boundary('${a}','sms','${key}',6000,repeat('a',64),'SYNTHETIC-sms');select pg_sleep(0.2);commit;`);
 const race=await Promise.allSettled([reserve('race-a'),reserve('race-b')]);
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
 assert.match(race.find(r=>r.status==='rejected').reason.message,/INTERNAL_SPEND_LIMIT/);
 assert.equal(await sql(`select public.internal_account_status('${a}')->>'heldBudgetMicros'`),'6000');
 const change=()=>sql(`begin;set local role service_role;select public.internal_account_policy_change('${a}','${a}',2,true,'{"sms":10000,"email":10000,"voicemail":10000,"ai":10000}',50000000,'Synthetic multi-backend policy race');select pg_sleep(0.2);commit;`);
 const cas=await Promise.allSettled([change(),change()]);assert.equal(cas.filter(r=>r.status==='fulfilled').length,1);assert.match(cas.find(r=>r.status==='rejected').reason.message,/INTERNAL_POLICY_CONFLICT/);
 console.log('Internal accounts: hosted-compatible UUID schema, real multi-backend spending serialization and policy CAS passed; no providers.');
};
