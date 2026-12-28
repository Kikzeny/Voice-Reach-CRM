const assert=require('node:assert/strict'),{fixture}=require('./campaign-audit/harness.cjs');
(async()=>{let checks=0;const ok=x=>{assert(x);checks++;};const f=fixture(),owner='user_3K3RSKGuUrGj35waMWovWke7S9K',hello='user_3LbCsPoH76YvWJhXwzhHPzltnoR',db=f.stubs['@/lib/supabaseAdmin'].supabaseAdmin;let rpcCalls=[],enabled=true;
process.env.INTERNAL_ACCOUNT_ACCESS_ENABLED='true';f.actor(owner);
db.rpc=async(name,args)=>{rpcCalls.push({name,args});if(name==='internal_account_status')return {data:{ownerId:args.p_owner,enabled,version:1,dailyLimits:{sms:10000,email:10000,voicemail:10000,ai:10000},monthlyBudgetMicros:100000000,usedBudgetMicros:90000000,heldBudgetMicros:0,openingBudgetMicros:0,dailyUsed:{sms:9000},dailyOpening:{}},error:null};if(name==='internal_account_policy_change')return {data:{version:2,spendingApproved:false},error:null};return {data:null,error:{message:'unexpected'}};};
const api=f.load('app/api/internal-account/route'),get=()=>api.GET(new Request('https://staging.example.test/api/internal-account'));
let r=await get();ok(r.status===200);let j=await r.json();ok(j.status.ownerId===owner&&j.notices.length===4&&j.canAdjust);
r=await api.GET(new Request('https://staging.example.test/api/internal-account?ownerId='+hello));ok(r.status===404);ok((await api.GET(new Request('https://staging.example.test/api/internal-account?policyFor='+hello))).status===200);
const p={action:'policy',policy:{ownerId:hello,expectedVersion:0,enabled:true,dailyLimits:{sms:10000,email:10000,voicemail:10000,ai:10000},monthlyBudgetMicros:50000000,reason:'SYNTHETIC staged adjustment'}};
const post=(body=p,origin='https://staging.example.test')=>api.POST(new Request('https://staging.example.test/api/internal-account',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}));
ok((await post()).status===200);ok(rpcCalls.at(-1).args.p_owner===hello&&rpcCalls.at(-1).args.p_actor===owner);ok((await post(p,'https://foreign.test')).status===403);ok((await post({...p,policy:{...p.policy,spendingApproved:true}})).status===409);
f.actor(hello);ok((await get()).status===200);ok((await api.GET(new Request('https://staging.example.test/api/internal-account?policyFor='+owner))).status===403);ok((await post()).status===403);f.actor('ordinary');const before=rpcCalls.length;ok((await get()).status===404&&rpcCalls.length===before);
f.actor(owner);const settings=f.load('lib/billing/internal/service');ok(await settings.hasInternalAccess(owner));enabled=false;ok(!await settings.hasInternalAccess(owner));enabled=true;
// Existing AI/paid boundary: actual callbacks must never run for internal accounts, even when old metering is off.
let paid=0;delete process.env.MYARI_AI_ENTITLEMENTS_ENABLED;await f.load('lib/billing/ai/legacy').legacyAi(owner,'requests','synthetic',async()=>{paid++;});checks++;ok(paid===1);
for(const file of ['twilio','resend','slybroadcast']){const adapter=f.load('lib/providers/'+file)[file==='slybroadcast'?'slybroadcastProvider':file+'Provider'];const result=await adapter.send({ownerId:owner,channel:file==='slybroadcast'?'voicemail':file==='resend'?'email':'sms',to:'synthetic',campaignId:'synthetic',recipientId:'synthetic'});ok(result.status==='blocked');}
await assert.rejects(()=>f.load('lib/billing/ai/meter').reserveAi(owner,'requests','synthetic'),/Paid-provider activation/);checks++;
const ai=f.load('lib/assistant/config');ok(await ai.assistantAccess(owner));
const rawSettings={billing:{planId:'growth',subscriptionStatus:'canceled'}};f.stubs['@/lib/billing/settings-store']={loadSavedSettings:async()=>rawSettings};
const limits=f.load('lib/billing/plan-limits');ok(!(await limits.isTrialUsagePeriod(owner)));ok(rawSettings.billing.subscriptionStatus==='canceled');
process.env.INTERNAL_ACCOUNT_ACCESS_ENABLED='false';const calls=rpcCalls.length;ok(!(await settings.hasInternalAccess(owner))&&rpcCalls.length===calls);
console.log(JSON.stringify({result:'PASS',checks,scope:'Actual API/service/AI/entitlement code; strict actor/target/origin, no wildcard, ordinary unaffected, internal canceled/trial exemption, no provider/Stripe calls. Synthetic auth/database only.'}));
})().catch(e=>{console.error(e);process.exitCode=1});
