import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { ANNUAL_GOALS, COMMERCIAL_ANNUAL_GOALS, parseAnnualGoalsForAudience, annualGoalFollowUpsForAudience } from "../lib/campaigns/annual-goals.ts";
import { annualGoalsConfig, annualGoalsAudienceForBinding } from "../lib/campaigns/annual-goals-config.ts";
import { createAnnualGoalsSubmission } from "../lib/campaigns/annual-goals-submission.ts";
import { sealAnnualGoalBinding, openAnnualGoalBinding } from "../lib/campaigns/annual-goals-token.ts";
const origin="https://isolated.example.invalid", key=randomBytes(32), now=100000;
const owner="synthetic-tenant", residential=randomUUID(), commercial=randomUUID();
const cfg={key,origin,ownerId:owner,campaignId:residential,commercialCampaignId:commercial,commercialFinanceEmail:"finance@example.invalid"};
const bind=(campaignId,ownerId=owner)=>({campaignId,ownerId,recipientId:randomUUID(),contactId:randomUUID()});
const token=b=>sealAnnualGoalBinding(b,key,30000,now);
const post=(body)=>new Request(origin+"/api/public/annual-goals",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)});
test("six residential, five commercial actionable distinct goals; finance is not an interest ID",()=>{
  assert.equal(ANNUAL_GOALS.length,6); assert.equal(COMMERCIAL_ANNUAL_GOALS.length,5);
  assert.ok(COMMERCIAL_ANNUAL_GOALS.every(g=>g.en&&g.es&&g.task&&g.id.startsWith("commercial_")));
  for(const [a,b] of [["residential","commercial"],["commercial","residential"]]){
    const ids=(a==="residential"?ANNUAL_GOALS:COMMERCIAL_ANNUAL_GOALS).map(g=>g.id);
    assert.deepEqual(parseAnnualGoalsForAudience(ids,a),ids);
    assert.equal(parseAnnualGoalsForAudience(ids,b),null);
    assert.ok(annualGoalFollowUpsForAudience(ids,a).every(x=>x.outboundAuthorized===false));
    assert.equal(parseAnnualGoalsForAudience(["finance"],a),null);
  }
  assert.equal(parseAnnualGoalsForAudience(["buy","commercial_space"],"commercial"),null);
});
test("commercial config is optional, distinct from residential, and finance address must be literal",()=>{
  const env={ANNUAL_GOALS_ENABLED:"true",ANNUAL_GOALS_ORIGIN:origin,ANNUAL_GOALS_TOKEN_KEY:key.toString("base64url"),ANNUAL_GOALS_KIKREALTY_OWNER_ID:owner,ANNUAL_GOALS_KIKREALTY_CAMPAIGN_ID:residential,ANNUAL_GOALS_KIKREALTY_COMMERCIAL_CAMPAIGN_ID:commercial,ANNUAL_GOALS_COMMERCIAL_FINANCE_EMAIL:"finance@example.invalid"};
  const prev=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  try {
    Object.assign(process.env,env);assert.equal(annualGoalsConfig().commercialCampaignId,commercial);
    process.env.ANNUAL_GOALS_KIKREALTY_COMMERCIAL_CAMPAIGN_ID=residential;
    assert.equal(annualGoalsConfig().commercialCampaignId,null);
    process.env.ANNUAL_GOALS_KIKREALTY_COMMERCIAL_CAMPAIGN_ID=commercial;
    process.env.ANNUAL_GOALS_COMMERCIAL_FINANCE_EMAIL="finance@example.invalid?bcc=other@example.invalid";
    assert.equal(annualGoalsConfig().commercialCampaignId,null);
    process.env.ANNUAL_GOALS_ENABLED="false";assert.equal(annualGoalsConfig(),null);
  } finally {for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
test("authenticated campaign binding decides the audience, not an asserted field or goal",async()=>{
  const calls=[];
  const handler=createAnnualGoalsSubmission({enabled:true,origin,
    openToken:t=>{const b=openAnnualGoalBinding(t,key,now);return b&&annualGoalsAudienceForBinding(cfg,b)?b:null;},
    parseGoals:(g,b)=>{const a=annualGoalsAudienceForBinding(cfg,b);return a?parseAnnualGoalsForAudience(g,a):null;},
    record:async(b,g)=>{calls.push([b,g]);return "saved";}});
  const r=bind(residential),c=bind(commercial);
  for(const body of [{token:token(r),goals:["commercial_space"]},{token:token(c),goals:["buy"]},{token:token(c),goals:["commercial_space","finance"]},{token:token(bind(commercial,"foreign")),goals:["commercial_space"]},{token:token(bind(randomUUID())),goals:["buy"]},{token:token(c),goals:["commercial_space"],audience:"residential"}])
    assert.equal((await handler(post(body))).status,400);
  assert.equal(calls.length,0);
  assert.equal((await handler(post({token:token(r),goals:["valuation"]}))).status,200);
  assert.equal((await handler(post({token:token(c),goals:["commercial_valuation","commercial_space","commercial_space"]}))).status,200);
  assert.deepEqual(calls,[[r,["valuation"]],[c,["commercial_space","commercial_valuation"]]]);
});

// Node's native TS test loader does not resolve Next's extensionless TS imports.
// Install a scoped resolver for this test only; production uses Next's normal resolver.
test("provider-ready links use one opaque fragment and the bound campaign's goal set",async()=>{
  const { registerHooks }=await import("node:module");
  const hook=registerHooks({resolve(specifier,context,nextResolve){
    if (context.parentURL?.endsWith("/lib/campaigns/annual-goals-link.ts") && /^\.\/annual-goals(?:-config|-token)?$/.test(specifier))
      return nextResolve(specifier+".ts",context);
    return nextResolve(specifier,context);
  }});
  try {
    const {createAnnualGoalsLink}=await import("../lib/campaigns/annual-goals-link.ts");
    const b=bind(commercial), raw=createAnnualGoalsLink(cfg,b,"commercial_valuation",30000,now);
    const u=new URL(raw);assert.equal(u.origin,origin);
    assert.equal(u.searchParams.get("audience"),"commercial");
    assert.equal(u.searchParams.has("token"),false);assert.ok(!raw.includes(b.recipientId));
    const params=new URLSearchParams(u.hash.slice(1));
    assert.equal(params.get("goal"),"commercial_valuation");
    assert.deepEqual(openAnnualGoalBinding(params.get("token"),key,now),b);
    assert.equal(createAnnualGoalsLink(cfg,b,"buy",30000,now),null);
    assert.equal(createAnnualGoalsLink(cfg,b,"finance",30000,now),null);
    assert.equal(createAnnualGoalsLink(cfg,bind(randomUUID()),"buy",30000,now),null);
  } finally {hook.deregister();}
});
