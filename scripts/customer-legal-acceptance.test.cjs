const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createHash } = require("node:crypto");
const { stripTypeScriptTypes } = require("node:module");
const { test } = require("node:test");
const { readFileSync } = fs;
const ctx = vm.createContext({ Request, Response, Headers, console });
let rows = [], unavailable = false, fetches = [], fetchImpl;
ctx.fetch = (...args) => { fetches.push(args); return fetchImpl(...args); };
const table = {
  insert(row) {
    if (unavailable) return Promise.resolve({error:{code:"XX000"}});
    if (rows.some(r => r.owner_id===row.owner_id && r.actor_id===row.actor_id && r.stage===row.stage && r.bundle_hash===row.bundle_hash))
      return Promise.resolve({error:{code:"23505"}});
    rows.push({...row, accepted_at:"2026-12-29T00:00:00Z"});
    return Promise.resolve({error:null});
  },
  select() {
    const conditions = {};
    return { eq(key,value) { conditions[key]=value; return this; },
      async maybeSingle() {
        if (unavailable) return {error:{code:"XX000"}};
        return {error:null,data:rows.find(row=>Object.entries(conditions).every(([k,v])=>row[k]===v))??null};
      }
    };
  }
};
const mock = {
  "server-only": {},
  "node:crypto": {createHash},
  "@/lib/supabaseAdmin": {supabaseAdmin:{from(name){assert.equal(name,"customer_legal_acceptance_receipts");return table;}}},
  "@/lib/api-response": {apiError:(error,init)=>Response.json({error,code:init.code,details:init.details},{status:init.status})}
};
const cache=new Map();
function moduleFor(name){
  if(cache.has(name))return cache.get(name);
  let vmModule;
  if(name in mock){
    vmModule=new vm.SyntheticModule(Object.keys(mock[name]),function(){
      for(const [key,value] of Object.entries(mock[name]))this.setExport(key,value);
    },{context:ctx,identifier:name});
  }else{
    const path=name.startsWith("./")?"lib/legal/"+name.slice(2)+".ts":name;
    vmModule=new vm.SourceTextModule(stripTypeScriptTypes(readFileSync(path,"utf8")),{context:ctx,identifier:name});
  }
  cache.set(name,vmModule);return vmModule;
}
async function load(name){
  const m=moduleFor(name);
  if (m.status==="unlinked") await m.link(specifier=>moduleFor(specifier));
  if(m.status==="linked")await m.evaluate();
  return m.namespace;
}
test("versioned receipt rejects unaccepted, wrong account, stale version and missing storage; retries are immutable",async()=>{
  const api=await load("lib/legal/acceptance-receipts.ts");
  const a=api.acceptanceChallenge("fictional-a","trial");
  assert.equal((await api.checkCustomerAcceptance("fictional-a","trial")).status,428);
  assert.equal(await api.recordCustomerAcceptance("fictional-b",a),false);
  assert.equal(await api.recordCustomerAcceptance("fictional-a",{...a,bundleHash:"0".repeat(64)}),false);
  assert.equal(await api.recordCustomerAcceptance("fictional-a",a),true);
  assert.equal(await api.recordCustomerAcceptance("fictional-a",a),true);
  assert.equal(rows.length,1);
  assert.equal(await api.checkCustomerAcceptance("fictional-a","trial"),null);
  assert.equal((await api.checkCustomerAcceptance("fictional-a","paid")).status,428);
  assert.equal((await api.checkCustomerAcceptance("fictional-b","trial")).status,428);
  assert.equal((await api.checkCustomerAcceptance("fictional-b","trial",new Request("https://example.test",{headers:{"X-MyARI-Legal-Owner-Binding":a.ownerBinding}}))).status,409);
  unavailable=true;
  assert.equal((await api.checkCustomerAcceptance("fictional-a","trial")).status,503);
  unavailable=false;
});
test("browser only retries a proven 428 after acceptance, one time; decline and failure do not retry",async()=>{
  const api=await load("lib/legal/acceptance-receipts.ts");
  const client=await load("lib/legal/acceptance-client.ts");
  const details=api.acceptanceChallenge("fictional-a","paid");
  const reject=()=>Response.json({code:"customer_terms_required",details},{status:428});
  fetches=[];fetchImpl=async()=>reject();
  let unregister=client.registerCustomerAcceptancePresenter(async()=>false);
  assert.equal((await client.fetchWithCustomerAcceptance("/api/billing/checkout",{method:"POST"})).status,428);
  assert.equal(fetches.length,1);unregister();
  fetches=[];unregister=client.registerCustomerAcceptancePresenter(async()=>true);
  fetchImpl=async()=>fetches.length===1?reject():new Response("ok");
  assert.equal((await client.fetchWithCustomerAcceptance("/api/billing/checkout",{method:"POST"})).status,200);
  assert.equal(fetches.length,2);
  assert.equal(new Headers(fetches[1][1].headers).get("X-MyARI-Legal-Owner-Binding"),details.ownerBinding);
  fetches=[];fetchImpl=async()=>{throw new Error("uncertain")};
  await assert.rejects(client.fetchWithCustomerAcceptance("/api/billing/checkout",{method:"POST"}));
  assert.equal(fetches.length,1);unregister();
});
test("policy source digests match, all audited activation handlers have server guards before Stripe mutations",async()=>{
  const contract=await load("./acceptance-contract");
  for(const [path,hash] of Object.entries(contract.CUSTOMER_POLICY_BUNDLE.sourceSha256)){
    assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"),hash,path+" changed: require a new legal version/archive");
  }
  for(const [path,provider] of [
    ["app/api/billing/start-trial/route.ts","await startTrialSubscriptionForOwner("],
    ["app/api/billing/checkout/route.ts","await stripe.customers.create("],
    ["app/api/billing/add-payment-method/route.ts","await createPaymentMethodSetupSession("],
    ["app/api/billing/ai/checkout/route.ts","await newAiCheckout("],
    ["app/api/billing/portal/route.ts","await stripe.billingPortal.sessions.create("]]){
    const content=readFileSync(path,"utf8");
    const guard=content.indexOf("await checkCustomerAcceptance(");
    assert.ok(guard>=0 && guard<content.indexOf(provider),path);
  }
  const sql=readFileSync("docs/engineering/customer-legal-acceptance-schema.sql","utf8");
  assert.match(sql,/enable row level security/);
  assert.match(sql,/from public, anon, authenticated, service_role/);
  assert.doesNotMatch(sql,/grant\s+(?:update|delete)/i);
  const host=readFileSync("components/legal/customer-acceptance-host.tsx","utf8");
  assert.match(host,/setChecked\(false\)/);
  assert.match(host,/disabled=\{!checked \|\| busy\}/);
  assert.match(readFileSync("app/api/billing/portal/route.ts","utf8"),/!cancelOnly && trial/);
});
