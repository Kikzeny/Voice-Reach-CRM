-- PROPOSED ONLY. No execution authorized. Both $100/month budgets approved in principle; Production execution still requires approval.
-- Run ONLY after the matching infrastructure, recovery, CI and identity gates pass.
-- This changes entitlement metadata only; it DOES NOT authorize expenditure or provider activation.
begin;
select public.internal_account_policy_change(
 'user_3K3RSKGuUrGj35waMWovWke7S9K','user_3K3RSKGuUrGj35waMWovWke7S9K',0,true,
 '{"sms":10000,"email":10000,"voicemail":10000,"ai":10000}'::jsonb,100000000,
 'Owner-approved permanent internal product access; spending remains disabled');
select public.internal_account_policy_change(
 'user_3K3RSKGuUrGj35waMWovWke7S9K','user_3LbCsPoH76YvWJhXwzhHPzltnoR',0,true,
 '{"sms":10000,"email":10000,"voicemail":10000,"ai":10000}'::jsonb,100000000,
 'Owner-approved separate internal tenant access; spending remains disabled');
commit;
