/* Synthetic transport and DB boundary only. No real credentials, sends or network. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const origin = "https://accelerator-qa.vercel.app";
const owner = "user_syntheticAccelerator";
const sid = "00000000-0000-4000-8000-000000000001";
const signing = "whsec_" + Buffer.from("synthetic-not-a-live-webhook-secret").toString("base64");
const previous = {};
const environment = {
  VERCEL_ENV: "preview", MYARI_ACCELERATOR_ENABLED: "true",
  MYARI_ACCELERATOR_OWNER_ID: owner, MYARI_ACCELERATOR_ORIGIN: origin,
  MYARI_ACCELERATOR_TOKEN_SECRET: "synthetic-test-token-secret-do-not-deploy-000",
  MYARI_ACCELERATOR_WEBHOOK_SECRET: signing,
  MYARI_ACCELERATOR_QA_EMAILS: "qa@example.test", RESEND_API_KEY: "synthetic",
  RESEND_FROM_EMAIL: "MyARI <hello@myari.io>",
  NEXT_PUBLIC_SUPABASE_URL: "https://jzgbalyusrhkrolrrssx.supabase.co",
};
for (const [key,value] of Object.entries(environment)) { previous[key] = process.env[key]; process.env[key] = value; }
let rpcCalls = [], sent = [], dbMode = "send", providerMode = "accept";
const db = { rpc: async (name,p) => {
  rpcCalls.push({ name,p });
  if (name === "accelerator_begin") {
    if(dbMode === "rate") return {error:{message:"rate_limited"}};
    if(dbMode === "conflict") return {error:{message:"request_conflict"}};
    return { data: {receiptId:p.p_request,send:dbMode==="send",alreadyAccepted:dbMode==="duplicate",includeConfirmation:p.p_marketing,leadId:sid}};
  }
  if(name === "accelerator_record") return {data:{ok:true,receiptId:p.p_request,accepted:true}};
  if(name === "accelerator_preference") return {data:{ok:true,status:p.p_action==="confirm"?"confirmed":"suppressed"}};
  if(name === "accelerator_provider_event") return {data: dbMode==="unmatched"?{ok:false,retry:true}:{ok:true,matched:true}};
  throw Error("Unexpected RPC");
}};
const stubs = {
  "server-only":{}, "@/lib/supabaseAdmin":{supabaseAdmin:db},
  "@/lib/billing/internal/policy":{INTERNAL_IDS:["user_liveFound","user_liveBusiness"]},
  "@/lib/api-response":{apiError:(error,init={})=>Response.json({success:false,error},{status:init.status||500}), apiSuccess:(data)=>Response.json({success:true,data})}
};
const cache = new Map();
function load(file) {
  const full = path.extname(file) ? file : file + ".ts";
  if(cache.has(full)) return cache.get(full).exports;
  const mod={exports:{}}; cache.set(full,mod);
  const code=ts.transpileModule(fs.readFileSync(full,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  function local(id) {
    if(id in stubs)return stubs[id];
    if(id.startsWith("@/"))return load(path.join(root,id.slice(2)));
    if(id.startsWith("."))return load(path.resolve(path.dirname(full),id));
    return require(id);
  }
  new Function("require","module","exports",code)(local,mod,mod.exports);
  return mod.exports;
}
const route = load(path.join(root,"app/api/public/accelerator/route.ts"));
const pref = load(path.join(root,"app/api/public/accelerator/preferences/route.ts"));
const hook = load(path.join(root,"app/api/public/accelerator/webhook/route.ts"));
const config = load(path.join(root,"lib/marketing/accelerator/config.ts"));
const service = load(path.join(root,"lib/marketing/accelerator/service.ts"));
const beforeFetch = global.fetch;
global.fetch = async (url, options) => {
  assert.equal(url, "https://api.resend.com/emails");
  sent.push({payload:JSON.parse(options.body),key:options.headers["Idempotency-Key"]});
  return Response.json(providerMode==="accept"?{id:"mock-provider-1"}:{},{status:providerMode==="accept"?200:500});
};
const body={requestId:sid,name:"QA Realtor",email:"QA@example.test",marketing:false,version:"2026-12-23.1",website:"",attribution:{source:"facebook",medium:"group",content:"group_001"}};
const request=(overrides={},headers={})=>new Request(origin+"/api/public/accelerator",{method:"POST",headers:{"content-type":"application/json",origin,...headers},body:JSON.stringify({...body,...overrides})});
(async()=>{
  assert.ok(config.acceleratorConfig());
  process.env.MYARI_ACCELERATOR_ENABLED="false"; assert.equal(config.acceleratorConfig(),null);
  assert.equal((await route.POST(request())).status,503);
  assert.ok(config.acceleratorConfig(true));
  process.env.MYARI_ACCELERATOR_ENABLED="true";
  process.env.NEXT_PUBLIC_SUPABASE_URL="https://qlochlyyimulyzzrzyac.supabase.co"; assert.equal(config.acceleratorConfig(),null);
  process.env.NEXT_PUBLIC_SUPABASE_URL=environment.NEXT_PUBLIC_SUPABASE_URL;
  assert.equal((await route.POST(request({}, {origin:"https://other.test"}))).status,403);
  assert.equal((await route.POST(request({email:"unknown@example.test"}))).status,403);
  assert.equal((await route.POST(request({website:"spam"}))).status,400);
  assert.equal((await route.POST(request({name:"a".repeat(5000)}))).status,413);
  assert.equal(sent.length,0);
  let r=await route.POST(request());
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{success:true,data:{delivery:"accepted",confirmationRequested:false}});
  assert.equal(sent.length,1); assert.equal(sent[0].payload.to[0],"qa@example.test");
  assert.equal(sent[0].payload.reply_to,"hello@myari.io");
  assert.match(sent[0].payload.text,/kit\.pdf/); assert.doesNotMatch(sent[0].payload.text,/#confirm=/);
  assert.match(sent[0].payload.html,/Download My Complimentary Kit/);
  assert.match(sent[0].payload.html,/brand\/myari-logo\.png/);
  assert.match(sent[0].payload.html,/hero\.webp/);
  assert.match(sent[0].payload.html,/241 Nob Hill Circle/);
  assert.doesNotMatch(sent[0].payload.html,/#confirm=|#unsubscribe=|Keep Growing Together/);
  assert.match(sent[0].payload.html,/https:\/\/accelerator-qa\.vercel\.app\/resources\/2027-realtor-accelerator\/kit\.pdf/);
  const productionEmail=service.acceleratorEmail({name:'<script>alert(1)</script>',origin:'https://www.myari.io',confirmation:'a'.repeat(64),unsubscribe:'b'.repeat(64)});
  assert.doesNotMatch(productionEmail.html,/<script>/);
  assert.match(productionEmail.html,/&lt;script&gt;/);
  assert.match(productionEmail.html,/https:\/\/www\.myari\.io\/resources\/2027-realtor-accelerator\/preferences#confirm=/);
  assert.doesNotMatch(productionEmail.html,/vercel\.app/);
  assert.equal(rpcCalls[0].p.p_marketing,false); assert.equal(rpcCalls[0].p.p_owner,owner);
  assert.equal(rpcCalls[0].p.p_attribution.content,"group_001");
  assert.equal(sent[0].key,"accelerator-"+sid);
  const opt=await route.POST(request({marketing:true})); assert.equal(opt.status,200);
  assert.match(sent[1].payload.html,/Confirm My Email Subscription/);
  assert.match(sent[1].payload.html,/48 hours/);
  assert.match(sent[1].payload.html,/#confirm=[a-f0-9]{64}/);
  assert.match(sent[1].payload.html,/#unsubscribe=[a-f0-9]{64}/);
  const text=sent[1].payload.text; assert.match(text,/#confirm=[a-f0-9]{64}/); assert.match(text,/#unsubscribe=[a-f0-9]{64}/);
  assert.match(text,/no marketing subscription is created/);
  const confirm=text.match(/#confirm=([a-f0-9]{64})/)[1];
  const unsub=text.match(/#unsubscribe=([a-f0-9]{64})/)[1];
  assert.ok(rpcCalls.some(x=>x.name==="accelerator_begin"&&x.p.p_confirm_hash===service.sha(confirm)));
  assert.ok(rpcCalls.some(x=>x.name==="accelerator_begin"&&x.p.p_unsub_hash===service.sha(unsub)));
  assert.ok(!rpcCalls.some(x=>x.name==="accelerator_preference"));
  const prefs=(token,action)=>new Request(origin+"/api/public/accelerator/preferences",{method:"POST",headers:{"content-type":"application/json",origin},body:JSON.stringify({token,action})});
  assert.equal((await pref.POST(prefs(confirm,"confirm"))).status,200);
  process.env.MYARI_ACCELERATOR_ENABLED="false";
  assert.equal((await pref.POST(prefs(unsub,"unsubscribe"))).status,200);
  process.env.MYARI_ACCELERATOR_ENABLED="true";
  dbMode="duplicate"; const count=sent.length; assert.equal((await route.POST(request())).status,200); assert.equal(sent.length,count);
  dbMode="rate"; assert.equal((await route.POST(request())).status,429);
  dbMode="conflict"; assert.equal((await route.POST(request())).status,409);
  dbMode="send"; providerMode="fail"; assert.equal((await route.POST(request())).status,503);
  const raw=JSON.stringify({type:"email.complained",data:{email_id:"mock-provider-1"}});
  const stamp=String(Math.floor(Date.now()/1000)), event="msg_synthetic";
  const sig=crypto.createHmac("sha256",Buffer.from(signing.slice(6),"base64")).update(event+"."+stamp+"."+raw).digest("base64");
  const webhook=(signature)=>new Request(origin+"/api/public/accelerator/webhook",{method:"POST",headers:{"svix-id":event,"svix-timestamp":stamp,"svix-signature":signature},body:raw});
  assert.equal((await hook.POST(webhook("v1,invalid"))).status,401);
  assert.equal((await hook.POST(webhook("v1,"+sig))).status,200);
  assert.equal(rpcCalls.at(-1).p.p_owner,owner); assert.equal(rpcCalls.at(-1).p.p_type,"email.complained");
  dbMode="unmatched"; assert.equal((await hook.POST(webhook("v1,"+sig))).status,503);
  const form=fs.readFileSync(path.join(root,"app/resources/2027-realtor-accelerator/form.tsx"),"utf8");
  assert.match(form,/\[marketing, setMarketing\] = useState\(false\)/);
  assert.match(form,/href="\/privacy"/);
  const kit=fs.readFileSync(path.join(root,"public/resources/2027-realtor-accelerator/kit.pdf"));
  assert.equal(crypto.createHash("sha256").update(kit).digest("hex"),"d9306220426153bd5ad8850ea0e45df3d64246923a329dd024982d020524b92c");
  const hero=fs.readFileSync(path.join(root,"public/resources/2027-realtor-accelerator/hero.webp"));
  assert.equal(crypto.createHash("sha256").update(hero).digest("hex"),"63330c29edf9c88c6716481a6f2e34de8a5300b30ca3fa0a45b4cac497b14acf");
  console.log("Accelerator synthetic public route checks PASS: config/origin, QA recipient allowlist, bounded validation, opt-out kit, optional confirmation/unsubscribe, idempotency, failure, signed correlated callback and exact approved assets. No real provider call.");
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{global.fetch=beforeFetch;for(const [key,value] of Object.entries(previous)) if(value===undefined)delete process.env[key];else process.env[key]=value;});
