const assert=require('node:assert/strict'),{fixture}=require('./campaign-audit/harness.cjs');
(async()=>{const f=fixture(),owner='user_3K3RSKGuUrGj35waMWovWke7S9K',contact=f.id(95);f.actor(owner);process.env.VERCEL_ENV='preview';process.env.NEXT_PUBLIC_SUPABASE_URL='https://jojgdfpmaxvbhobjrsbm.supabase.co';process.env.APP_BASE_URL='https://preview.example.test';f.tables.contacts=[{id:contact,owner_id:owner,phone:'+14075550199'}];let checks=0,reviewed=0;const api=f.load('app/api/contacts/[id]/customer-care/consent/route');
// A subscriber must never have to upload a carrier account image.
const fs=require("node:fs");
for (const file of ["components/messaging/managed-setup.tsx","components/messaging/sms-practice.tsx",
  "components/crm/customer-care-consent.tsx","components/settings/owner-sms-consent-manager.tsx"]) {
  const form=fs.readFileSync(file,"utf8");
  assert.doesNotMatch(form,/phoneControlEvidence|carrierAccountScreenshot|type\s*=\s*["']file["']/i);
}
const setup=f.load("lib/messaging/setup-schema").MessagingSetupSchema;
assert.equal(setup.shape.businessPhone.parse("(407) 555-0199"),"+14075550199");
assert.equal(setup.shape.businessPhone.parse("+1 407 555 0199"),"+14075550199");
assert(!setup.shape.businessPhone.safeParse("407-555-0199 ext 1").success);
const body={action:'record',requestId:f.id(96),service:true,method:'web_form',capturedAt:new Date(Date.now()-10000).toISOString(),permissionProof:'SYNTHETIC form archive',confirmationEvidence:'SYNTHETIC confirmation archive',disclosureVersion:'synthetic-v1'};
const post=(payload=body,origin=process.env.APP_BASE_URL,id=contact)=>api.POST(new Request(process.env.APP_BASE_URL,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)}),{params:Promise.resolve({id})});const ok=x=>{assert(x);checks++;};
let r=await post();ok(r.status===200);ok((await r.json()).sendingAuthorized===false);ok(f.tables.audit_logs[0].metadata.marketing===false&&f.tables.audit_logs[0].metadata.recordedBy===owner);ok((await post({...body,phoneControlEvidence:"unsolicited upload"})).status===400);ok((await post({...body,carrierScreenshot:'forbidden'})).status===400);ok((await post({...body,permissionProof:''})).status===400);ok((await post({...body,purpose:'marketing'})).status===400);ok((await post({...body,service:true,marketing:true})).status===400);ok((await post(body,'https://evil.example')).status===403);ok((await post({...body,capturedAt:new Date(Date.now()+60000).toISOString()})).status===400);ok((await post(body,process.env.APP_BASE_URL,f.id(99))).status===404);
f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.rpc=async(name,args)=>{assert.equal(name,'customer_care_consent_review');assert.equal(args.p_owner,owner);assert.equal(args.p_contact,contact);reviewed++;return {data:true,error:null};};ok((await post({action:'approve',receiptId:body.requestId,verificationAttested:true,reviewReference:'SYNTHETIC actual review'})).status===200);ok(reviewed===1);ok((await post({action:'approve',receiptId:body.requestId,verificationAttested:false,reviewReference:'SYNTHETIC actual review'})).status===400);
f.actor('ordinary');ok((await post()).status===404);f.actor(null);ok((await post()).status===401);
console.log(JSON.stringify({result:'PASS',checks,scope:'Real consent API, synthetic auth/database; owner/contact/origin/schema isolation, no marketing promotion, reviewed evidence only. Zero provider calls.'}));})().catch(e=>{console.error(e);process.exitCode=1});
