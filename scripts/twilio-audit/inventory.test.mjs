import assert from 'node:assert/strict';
import {client,pages,inventory} from './inventory.mjs';
let requests=[];
const read=client('test-user','test-secret',async(url,options)=>{
  requests.push({url:String(url),options});
  return {ok:true,json:async()=>({results:[]})};
});
await read('https://trusthub.twilio.com/v1/CustomerProfiles');
assert.equal(requests[0].options.method,'GET');
assert.equal(requests[0].options.redirect,'error');
for (const url of ['http://api.twilio.com/x','https://evil.example/x','https://api.twilio.com@evil.example/x','https://api.twilio.com:444/x'])
  await assert.rejects(()=>read(url),/Untrusted/);
assert.equal(requests.length,1);
let n=0;
assert.deepEqual(await pages(async()=>++n===1?{results:[1],meta:{next_page_url:'/v1/next'}}:{results:[2]},'https://trusthub.twilio.com/v1/start','results'),[1,2]);
await assert.rejects(()=>pages(async()=>({results:[],next_page_uri:'/x'}),'https://api.twilio.com/x','results'),/loop/);
await assert.rejects(()=>pages(async()=>({other:[]}), 'https://api.twilio.com/x','results'),/collection/);
const parent='AC'+'1'.repeat(32), profile='BU'+'2'.repeat(32), enduser='IT'+'3'.repeat(32);
const report=await inventory(async url=>{
  if(url.includes('Accounts.json'))return {accounts:[{sid:parent,auth_token:'NEVER_EXPORT'}]};
  if(url.includes('IncomingPhoneNumbers'))return {incoming_phone_numbers:[]};
  if(url.includes('EntityAssignments'))return {results:[{object_sid:enduser}]};
  if(url.includes('EndUsers/'))return {sid:enduser,type:'customer_profile_business_information',attributes:{business_identity:'isv_reseller_or_partner',tax_id:'NEVER_EXPORT'}};
  if(url.includes('CustomerProfiles'))return {results:[{sid:profile,account_sid:parent,status:'twilio-approved'}]};
  if(url.includes('BrandRegistrations'))throw new Error('Twilio HTTP 403');
  if(url.includes('Services'))return {services:[]};
  throw new Error('Unexpected route');
},parent);
assert.equal(report.accounts[0].profiles[0].businessInformation[0].business_identity,'isv_reseller_or_partner');
assert.equal(report.gaps.length,1);
assert.ok(!JSON.stringify(report).includes('NEVER_EXPORT'));
console.log('PASS: GET-only, redirect/host protection, pagination, malformed responses, identity linkage, secret exclusion and explicit access gaps. Synthetic only.');
