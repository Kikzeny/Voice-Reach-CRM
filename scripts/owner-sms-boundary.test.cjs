const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {prepared}=require('./owner-sms-service.test.cjs');
async function scenario(){
 const f=await prepared();
 process.env.ALLOW_LIVE_OUTBOUND='true';process.env.OWNER_SMS_SERVICE_ENABLED='true';
 f.assignment.approved_purpose='service';
 const render=f.load('lib/messaging/owner-sms/service-context');
 const {body,contextVersion}=await render.renderOwnerServiceMessage(f.input,f.phone);
 const operation='owner-service:'+createHash('sha256').update(JSON.stringify([f.owner,f.assignment.id,f.input.contactId,f.phone,f.input.purpose,f.input.contextId,contextVersion])).digest('hex');
 const request={ownerId:f.owner,contactId:f.input.contactId,to:f.phone,body,channel:'sms',campaignId:'automation-owner-service',recipientId:f.id(990),idempotencyKey:operation,ownerSmsService:{purpose:f.input.purpose,contextId:f.input.contextId}};
 const receipt=f.tables.audit_logs.find(x=>x.action==='OWNER_SMS_CONSENT_SUBMITTED');
 // Fixture evidence only, never written to a hosted project or obtained from a provider.
 const proof={id:f.id(991),owner_id:f.owner,action:'OWNER_SMS_CONFIRMATION_RESULT',created_at:new Date().toISOString(),metadata:{mode:'live',outcome:'accepted',phone:f.phone,receiptId:f.receipt,receiptDigest:receipt.metadata.digest,assignmentId:f.assignment.id,accountSid:f.assignment.account_sid,fromNumber:f.assignment.from_number,campaignSid:f.assignment.campaign_sid,messagingServiceSid:f.assignment.messaging_service_sid,confirmationVersion:f.load('lib/messaging/owner-sms/program').OWNER_SMS.version,scope:{service:true,marketing:false},providerSid:'SM'+'1'.repeat(32)}};
 f.tables.audit_logs.push(proof);
 f.tables.consent_records.push({owner_id:f.owner,contact_id:f.input.contactId,status:'Yes',consent_date:new Date().toISOString(),source:'SYNTHETIC',proof_reference:'SYNTHETIC',created_at:new Date().toISOString()});
 const auth=f.load('lib/providers/send-authorization');
 return {...f,request,proof,authorize:patch=>auth.authorizeLiveOutbound({...request,...patch})};
}
(async()=>{
 let checks=0;const ok=v=>{assert(v);checks++;};
 const f=await scenario();ok((await f.authorize()).length===0);ok(!!await f.store.ownerSmsConsentIssue(f.owner,f.phone));
 for(const patch of [{body:f.request.body+' Promotional offer'}, {ownerSmsService:{purpose:'marketing',contextId:f.input.contextId}}, {campaignId:f.id(20)}, {idempotencyKey:'new-key'}, {ownerId:'foreign'}, {to:'+14075550102'}])ok((await f.authorize(patch)).length>0);
 f.proof.metadata.mode='synthetic';ok((await f.authorize()).length>0);f.proof.metadata.mode='live';
 f.proof.metadata.receiptDigest='wrong';ok((await f.authorize()).length>0);
 const unclassified=await scenario();ok((await unclassified.authorize({ownerSmsService:undefined})).length>0);
 const mismatched=await scenario();mismatched.assignment.approved_purpose='marketing';ok((await mismatched.authorize()).length>0);
 const stopped=await scenario();stopped.tables.communication_suppressions.push({owner_id:stopped.owner,phone:stopped.phone,channel:'sms'});ok((await stopped.authorize()).length>0);
 const dnc=await scenario();dnc.tables.contacts[0].dnc=true;ok((await dnc.authorize()).length>0);
 const changed=await scenario();changed.tables.calendar_events[0].metadata.version='changed';ok((await changed.authorize()).length>0);
 const context=await scenario();context.tables.calendar_events[0].owner_id='foreign';ok((await context.authorize()).length>0);
 const dispatch=await scenario();process.env.MANAGED_SMS_PILOT_ENABLED='true';
 const key=Buffer.alloc(32,7);process.env.TWILIO_ISV_TOKEN_KEYRING=JSON.stringify({synthetic:key.toString('base64')});process.env.TWILIO_ISV_TOKEN_ACTIVE_KEY_ID='synthetic';
 dispatch.tables.isv_sms_assignments=[{...dispatch.assignment,active:true}];
 const crypto=dispatch.load('lib/messaging/isv/credentials');
 dispatch.tables.isv_provider_credentials=[{owner_id:dispatch.owner,account_sid:dispatch.assignment.account_sid,envelope:crypto.sealCredential('synthetic-token',{owner:dispatch.owner,accountSid:dispatch.assignment.account_sid},'synthetic',key)}];
 const db=dispatch.stubs['@/lib/supabaseAdmin'].supabaseAdmin;let claims=0;
 db.rpc=async(name,args)=>{ok(name==='isv_claim_sms_purpose'&&args.p_purpose==='service'&&args.p_owner===dispatch.owner&&args.p_key===dispatch.request.idempotencyKey);return {data:++claims===1,error:null};};
 const actualService=dispatch.load('lib/messaging/isv/service');
 ok((await actualService.prepareSms(dispatch.request)).operation===dispatch.request.idempotencyKey);
 await assert.rejects(()=>actualService.prepareSms(dispatch.request));checks++;
 db.rpc=async()=>({data:null,error:{message:'synthetic missing dependency'}});
 await assert.rejects(()=>actualService.prepareSms(dispatch.request));checks++;
 const disabled=await scenario();delete process.env.OWNER_SMS_SERVICE_ENABLED;ok((await disabled.authorize()).length>0);
 process.env.ALLOW_LIVE_OUTBOUND='false';ok((await disabled.authorize()).length>0);
 ok(f.payloads.length===0);
 console.log(JSON.stringify({result:'PASS',checks,scope:'Actual live authorization boundary with synthetic records/proof; no provider calls or live evidence created.'}));
})().catch(e=>{console.error(e);process.exitCode=1});
