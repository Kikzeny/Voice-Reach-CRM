import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEmailDestination, emailSuppressionIssue, projectEmailSuppression } from "../lib/providers/email-suppression-candidate.ts";
const binding={ownerId:"tenant-a",messageId:"synthetic-receipt",channel:"email",provider:"resend",emailDestination:"buyer@example.test"};
test("exact address normalization, no multiple recipients or header injection",()=>{
  assert.equal(normalizeEmailDestination(" Buyer@Example.Test "),"buyer@example.test");
  for(const input of ["buyer@example.test,other@example.test","User <buyer@example.test>","a@b","x@x.test\r\nBcc: other@example.test",null]) assert.equal(normalizeEmailDestination(input),null);
});
test("address-level failure closes before dispatch; scoped guard cannot grant consent",async()=>{
  const calls=[];
  const rpc=async(name,args)=>{calls.push([name,args]); return {data:false,error:null};};
  assert.equal(await emailSuppressionIssue(rpc,"tenant-a"," Buyer@Example.Test "),null);
  assert.deepEqual(calls,[["email_address_blocked_candidate",{p_owner:"tenant-a",p_email:"buyer@example.test"}]]);
  assert.match(await emailSuppressionIssue(async()=>({data:true,error:null}),"tenant-a","buyer@example.test"),/not eligible/);
  for(const fn of [async()=>({data:null,error:null}),async()=>({data:false,error:"error"}),async()=>{throw Error("secret")}]) assert.match(await emailSuppressionIssue(fn,"tenant-a","buyer@example.test"),/could not be verified/);
});
test("verified exact event address and owner-bound ledger only; no guessed or multi-recipient address",async()=>{
  const calls=[];const rpc=async(name,args)=>{calls.push([name,args]);return {data:true,error:null};};
  for(const event of [{type:"opt_out",recipients:["changed@example.test"]},{type:"opt_out",recipients:["buyer@example.test","other@example.test"]},{type:"delivered",recipients:["buyer@example.test"]},{type:"opt_out"}]) assert.equal(await projectEmailSuppression(rpc,binding,event),false);
  for(const b of [{...binding,emailDestination:null},{...binding,channel:"sms"},{...binding,provider:"twilio"}]) assert.equal(await projectEmailSuppression(rpc,b,{type:"opt_out",recipients:["buyer@example.test"]}),false);
  assert.equal(calls.length,0);
  assert.equal(await projectEmailSuppression(rpc,binding,{type:"opt_out",recipients:["Buyer@Example.Test"]}),true);
  assert.deepEqual(calls,[["record_email_suppression_candidate",{p_owner:"tenant-a",p_message:"synthetic-receipt",p_email:"buyer@example.test",p_event_type:"opt_out"}]]);
  assert.equal(await projectEmailSuppression(async()=>({data:false,error:null}),binding,{type:"bounced",recipients:["buyer@example.test"]}),false);
});
