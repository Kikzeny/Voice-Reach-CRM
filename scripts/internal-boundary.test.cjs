const assert=require('node:assert/strict'),{fixture}=require('./campaign-audit/harness.cjs');
(async()=>{const f=fixture(),owner='user_3K3RSKGuUrGj35waMWovWke7S9K';let calls=0,reserves=0,settles=[],seen=new Set(),fail=false,replyStatus=200;const original=global.fetch;let checks=0;
f.stubs['@/lib/billing/internal/service']={hasInternalAccess:async id=>id===owner};
f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.rpc=async(name,args)=>{if(name==='internal_account_reserve_boundary'){reserves++;if(seen.has(args.p_key))return {data:{fresh:false},error:null};seen.add(args.p_key);return {data:{fresh:true,id:args.p_key},error:null};}if(name==='internal_account_settle'){settles.push(args.p_outcome);return {error:null};}throw Error('unexpected RPC');};
global.fetch=async()=>{calls++;if(fail)throw Error('synthetic timeout');return new Response('{}',{status:replyStatus});};
const {internalProviderFetch:send,withInternalAi:context,stableInternalOperation}=f.load('lib/billing/internal/execution');const body={method:'POST',body:JSON.stringify({model:'SYNTHETIC',max_tokens:100,messages:[]})};const url='https://api.anthropic.com/v1/messages';
try{
 process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED='false';await assert.rejects(()=>context(owner,'disabled',()=>send(url,body)),/disabled/);checks++;assert.equal(calls,0);checks++;
 // Ordinary subscribers retain their existing transport, without the internal budget RPC.
 await send(url,body,{ownerId:'ordinary'});assert.equal(calls,1);assert.equal(reserves,0);checks++;
 process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED='true';await assert.rejects(()=>send(url,body),/authenticated owner/);checks++;await context(owner,'first',()=>send(url,body));assert.equal(calls,2);assert.equal(reserves,1);assert.deepEqual(settles,['committed']);checks++;
 await assert.rejects(()=>context(owner,'first',()=>send(url,body)),/duplicate/);assert.equal(calls,2);checks++;
 await assert.rejects(()=>context(owner,'bad',()=>send(url,{...body,body:JSON.stringify({model:'bad',max_tokens:999999})})),/envelope/);assert.equal(calls,2);checks++;
 await assert.rejects(()=>context(owner,'external-tool',()=>send('https://api.openai.com/v1/responses',{...body,body:JSON.stringify({model:'test',max_output_tokens:100,tools:[{type:'web_search'}]})})),/Hosted paid tools/);checks++;
 fail=true;await context(owner,'uncertain',async()=>{await assert.rejects(()=>send(url,body),/timeout/);await assert.rejects(()=>send(url,body),/uncertain/);});assert.equal(calls,3);assert.equal(settles.at(-1),'unknown');checks++;
 await assert.rejects(()=>context(owner,'uncertain',()=>send(url,body)),/duplicate/);assert.equal(calls,3);checks++;
 fail=false;process.env.ALLOW_LIVE_OUTBOUND='false';await assert.rejects(()=>send('https://api.resend.com/emails',body,{ownerId:owner,operationKey:'email-one',kind:'email',contract:'resend:email-single-recipient-v1'}),/Outbound/);assert.equal(calls,3);checks++;
 assert.throws(()=>context(owner,'cross',()=>context('ordinary','bad',()=>send(url,body))),/owner mismatch/);checks++;
 process.env.ALLOW_LIVE_OUTBOUND='true';
 await assert.rejects(()=>send('https://api.resend.com/emails',{method:'POST',body:JSON.stringify({to:['one@example.test','two@example.test']})},{ownerId:owner,operationKey:'bulk-denied',kind:'email',units:1,contract:'resend:email-single-recipient-v1'}),/one recipient/);assert.equal(calls,3);checks++;
 replyStatus=503;await context(owner,'upstream-uncertain',async()=>{await send(url,body);await assert.rejects(()=>send(url,body),/uncertain/);});assert.equal(calls,4);assert.equal(settles.at(-1),'unknown');checks++;
 replyStatus=200;process.env.RESEND_API_KEY='synthetic-placeholder';process.env.RESEND_FROM_EMAIL='sender@example.test';
 const adapter=f.load('lib/providers/resend').resendProvider;
 await adapter.send({ownerId:owner,idempotencyKey:'adapter-one',channel:'email',to:'recipient@example.test',body:'SYNTHETIC ONLY',subject:'Synthetic',campaignId:'synthetic',recipientId:'synthetic'});
 assert.equal(calls,5);assert.equal(settles.at(-1),'committed');checks++;
 const request=()=>new Request('https://preview.example/api/ai/generate',{method:'POST',body:'{"subject":"synthetic"}'});assert.equal(await stableInternalOperation(request()),await stableInternalOperation(request()));checks++;
 await assert.rejects(()=>stableInternalOperation(new Request('https://preview.example/api/ai/generate',{method:'POST',body:'a'.repeat(70000)})),/explicit operation key/);checks++;
 console.log(JSON.stringify({result:'PASS',checks,scope:'Actual paid HTTP boundary; all HTTP mocked. Reserve-before-fetch, disabled flags, scoped payload bounds, ordinary unchanged, duplicate retries, uncertain holds, owner isolation and stable intent keys.'}));
}finally{global.fetch=original;delete process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED;}})().catch(e=>{console.error(e);process.exitCode=1});
