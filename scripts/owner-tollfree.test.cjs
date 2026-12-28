const assert=require('node:assert/strict');
const {fixture}=require('./campaign-audit/harness.cjs');
(async()=>{
 const f=fixture(),m=f.load('lib/messaging/isv/tollfree'),owner=f.load('lib/messaging/owner-sms/store').OWNER_SMS_OWNER_ID;
 process.env.OWNER_TOLLFREE_RECOVERY_ENABLED='true';
 const a={id:f.id(30),owner_id:owner,registration_kind:'toll_free',tollfree_verification_sid:m.OWNER_TOLLFREE.verificationSid,from_number:m.OWNER_TOLLFREE.number,account_sid:'AC'+'1'.repeat(32),phone_sid:'PN'+'2'.repeat(32),messaging_service_sid:null,brand_sid:null,campaign_sid:null,approved_purpose:'service'};
 const business={legal_name:'KIKZENY CARTAGENA LLC',website:'https://www.kikrealty.com'};
 const hh={sid:a.tollfree_verification_sid,account_sid:a.account_sid,status:'TWILIO_APPROVED',tollfree_phone_number_sid:a.phone_sid,tollfree_phone_number:a.from_number,business_name:business.legal_name,business_website:business.website,use_case_categories:['CUSTOMER_CARE'],opt_in_type:'WEB_FORM',opt_in_image_urls:['https://example.test/synthetic-consent']};
 const phone={sid:a.phone_sid,account_sid:a.account_sid,phone_number:a.from_number,capabilities:{sms:true}};
 let h={...hh},p={...phone},member=true,calls=0,checks=0;
 const ok=x=>{assert(x);checks++;}; const saved=global.fetch;
 try {
 global.fetch=async(url,opts)=>{assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert(/^https:\/\/(messaging|api)\.twilio\.com\//.test(url));calls++;return new Response(JSON.stringify(url.includes('/Tollfree/')?h:url.includes('/IncomingPhoneNumbers/')?p:{account_sid:a.account_sid,service_sid:member?a.messaging_service_sid:'wrong',sid:a.phone_sid,phone_number:a.from_number}),{status:200});};
 const read=()=>m.readOwnerTollfreeEvidence(a,'synthetic-token',business);
 ok((await read()).approved);ok(calls===2);
 for(const patch of [{status:'APPROVED'},{status:'IN_REVIEW'},{account_sid:'foreign'},{tollfree_phone_number_sid:'PN'+'3'.repeat(32)},{tollfree_phone_number:'+17602497947'},{business_name:'MyARI.io'},{business_website:'https://foreign.test'},{use_case_categories:['MARKETING']},{use_case_categories:['CUSTOMER_CARE','MARKETING']},{opt_in_image_urls:[]},{opt_in_type:null}]){h={...hh,...patch};ok(!(await read()).approved);}h={...hh};
 for(const patch of [{account_sid:'foreign'},{phone_number:'+17602497947'},{capabilities:{sms:false}},{sid:'PN'+'4'.repeat(32)}]){p={...phone,...patch};ok(!(await read()).approved);}p={...phone};
 a.messaging_service_sid='MG'+'5'.repeat(32);ok((await read()).approved);member=false;ok(!(await read()).approved);member=true;
 a.brand_sid='BN'+'6'.repeat(32);await assert.rejects(read);checks++;a.brand_sid=null;
 a.approved_purpose='marketing';await assert.rejects(read);checks++;a.approved_purpose='service';
 a.owner_id='foreign';await assert.rejects(read);checks++;a.owner_id=owner;
 delete process.env.OWNER_TOLLFREE_RECOVERY_ENABLED;const before=calls;await assert.rejects(read);checks++;ok(calls===before);
 ok(!JSON.stringify((h)).includes('synthetic-token'));
 const t=fixture();let posted,finished;
 t.stubs['./send-authorization']={authorizeLiveOutbound:async()=>[]};
 t.stubs['@/lib/messaging/isv/service']={prepareSms:async()=>({assignment:{...a,messaging_service_sid:null},token:'synthetic-token',to:'+14075550100',operation:'synthetic-tf'}),finishSms:async(...args)=>{finished=args;}};
 process.env.DELIVERY_EVIDENCE_ENABLED='true';process.env.APP_BASE_URL='https://staging.example.test';
 global.fetch=async(url,options)=>{posted={url,params:new URLSearchParams(options.body)};return new Response(JSON.stringify({sid:'SM'+'9'.repeat(32)}),{status:201});};
 const result=await t.load('lib/providers/twilio').twilioProvider.send({ownerId:owner,contactId:f.id(22),channel:'sms',to:'+14075550100',body:'SYNTHETIC Customer Care',campaignId:'automation-owner-service',recipientId:f.id(23)});
 ok(result.ok);ok(posted.params.get('From')===m.OWNER_TOLLFREE.number);ok(!posted.params.has('MessagingServiceSid'));ok(posted.params.get('StatusCallback')==='https://staging.example.test/api/messaging/isv/delivery');ok(finished[2]==='sent');
 }finally{global.fetch=saved;}
 console.log(JSON.stringify({result:'PASS',checks,scope:'Actual owner-only toll-free verifier, synthetic official API responses, GET-only verification and actual adapter with synthetic POST responses; no real provider calls.'}));
})().catch(e=>{console.error(e);process.exitCode=1});
