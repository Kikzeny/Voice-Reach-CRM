import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createAnnualGoalsSubmission } from "../lib/campaigns/annual-goals-submission.ts";
import { sealAnnualGoalBinding, openAnnualGoalBinding } from "../lib/campaigns/annual-goals-token.ts";
import { parseAnnualGoals } from "../lib/campaigns/annual-goals.ts";
const origin="https://isolated.example.invalid", key=randomBytes(32), now=100000;
const binding={ownerId:"synthetic-tenant",campaignId:randomUUID(),recipientId:randomUUID(),contactId:randomUUID()};
const token=sealAnnualGoalBinding(binding,key,30000,now);
const valid={token,goals:["buy","valuation"]};
function deps(overrides={}) {
  const calls=[];
  return { calls, handler:createAnnualGoalsSubmission({enabled:true,origin,openToken:t=>openAnnualGoalBinding(t,key,now),parseGoals:parseAnnualGoals,record:async(b,g)=>{calls.push([b,g]);return "saved";},...overrides}) };
}
const post=(body=valid,extra={})=>new Request(origin+"/api/public/annual-goals",{method:"POST",headers:{origin,"content-type":"application/json",...(extra.headers??{})},body:typeof body==="string"?body:JSON.stringify(body)});
test("GET, disabled, wrong origin and wrong content-type cannot write",async()=>{
  const d=deps();assert.equal((await d.handler(new Request(origin))).status,405);
  assert.equal((await deps({enabled:false}).handler(post())).status,503);
  assert.equal((await d.handler(post(valid,{headers:{origin:"https://other.invalid"}}))).status,403);
  assert.equal((await d.handler(post(valid,{headers:{"content-type":"text/plain"}}))).status,415);
  assert.equal(d.calls.length,0);
});
test("oversized, malformed, unknown, expired or tampered data rejected before writes",async()=>{
  const d=deps();for(const b of ["{","a".repeat(4097),{...valid,ownerId:"injected"},{token,goals:["nope"]},{token:token+"x",goals:["buy"]},{token:sealAnnualGoalBinding(binding,key,1,now-10),goals:["buy"]}]) assert.ok((await d.handler(post(b))).status>=400);
  assert.equal(d.calls.length,0);
});
test("verified token controls binding and only canonical explicit goals reach recorder",async()=>{
  const d=deps();const res=await d.handler(post({token,goals:["valuation","buy","buy"]}));
  assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true});assert.equal(res.headers.get("cache-control"),"no-store");
  assert.deepEqual(d.calls,[[binding,["buy","valuation"]]]);
});
test("idempotent storage result succeeds, denied/failed storage cannot claim success",async()=>{
  assert.equal((await deps({record:async()=> "already_saved"}).handler(post())).status,200);
  for(const result of ["already_submitted","unavailable","invalid","unrecognized"])assert.equal((await deps({record:async()=>result}).handler(post())).status,409);
  assert.equal((await deps({record:async()=>{throw Error("private database error");}}).handler(post())).status,503);
});
