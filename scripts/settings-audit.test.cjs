const assert=require('node:assert/strict'),test=require('node:test');const {fixture,id,owner}=require('./campaign-audit/harness.cjs');

test('Dotloop transaction viewing uses the signed-in connection and validates requested profiles', async (t) => {
  const f = fixture();
  f.stubs['server-only'] = {};
  const { DotloopError } = f.load("lib/integrations/dotloop-lifecycle.ts");
  const ownerChecks = [];
  f.stubs["@/lib/integrations/dotloop"] = {
    getValidDotloopAccessToken: async (requestedOwner) => {
      ownerChecks.push(requestedOwner);
      if (requestedOwner !== owner) throw new DotloopError("dotloop_reconnect_required", 409);
      return "qa-owned-token";
    },
  };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    requests.push(url);
    assert.equal(init.headers.Authorization, 'Bearer qa-owned-token');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.redirect, 'error');
    if (url.pathname === '/public/v2/profile') {
      return Response.json({ data: [{ id: 1, name: 'Other profile' }, { id: 2, name: 'Primary', default: true }] });
    }
    assert.equal(url.pathname, '/public/v2/profile/2/loop');
    assert.equal(url.searchParams.get('batch_number'), '2');
    assert.equal(url.searchParams.get('sort'), 'updated:desc');
    return Response.json({ meta: { total: 45 }, data: [
      { id: 12, name: 'Synthetic sale', status: 'UNDER_CONTRACT', loopUrl: 'https://www.dotloop.com/m/loop?viewId=12', documents: ['Private'] },
      { id: 13, name: 'Synthetic purchase', loopUrl: 'https://dotloop.com.example.test/m/loop' },
    ] });
  });
  const route = f.load('app/api/integrations/dotloop/transactions/route.ts');
  assert.equal(route.GET, undefined);
  const listTransactions = (query = '', origin = 'https://myari.example.test') => route.POST(
    new Request(`https://myari.example.test/transactions${query}`, {
      method: 'POST', headers: origin ? { origin } : {},
    }), {},
  );

  assert.equal((await listTransactions('', 'https://other.example.test')).status, 403);
  assert.equal((await listTransactions('', null)).status, 403);
  assert.deepEqual(ownerChecks, []);
  assert.equal(requests.length, 0);

  const result = await listTransactions('?page=2');
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  const { data } = await result.json();
  assert.equal(data.profileId, 2);
  assert.equal(data.hasNext, true);
  assert.equal(data.loops[0].href, 'https://www.dotloop.com/m/loop?viewId=12');
  assert.equal(data.loops[1].href, null);
  assert.equal(JSON.stringify(data).includes('Private'), false);
  assert.equal(JSON.stringify(data).includes('qa-owned-token'), false);
  assert.equal((await listTransactions('?profile=3')).status, 404);
  assert.equal(requests.length, 3);
  assert.equal((await listTransactions('?page=0')).status, 400);
  f.actor('unconnected-owner');
  assert.equal((await listTransactions()).status, 409);
  f.actor(null);
  assert.equal((await listTransactions()).status, 401);
  assert.equal(requests.length, 3);
  assert.deepEqual(ownerChecks, [owner, owner, 'unconnected-owner']);
});

test('Dotloop failures distinguish missing authorization from an empty account and mask provider errors', async (t) => {
  const f = fixture();
  f.stubs['server-only'] = {};
  const { DotloopError } = f.load("lib/integrations/dotloop-lifecycle.ts");
  let authorized = false;
  f.stubs["@/lib/integrations/dotloop"] = {
    getValidDotloopAccessToken: async () => {
      if (!authorized) throw new DotloopError("dotloop_reconnect_required", 409);
      return "qa-token";
    },
  };
  const { POST } = f.load('app/api/integrations/dotloop/transactions/route.ts');
  const listTransactions = () => POST(new Request('https://myari.example.test/transactions', {
    method: 'POST', headers: { origin: 'https://myari.example.test' },
  }), {});
  let providerResponse = Response.json({ error: 'private provider detail' }, { status: 403 });
  const fetch = t.mock.method(globalThis, 'fetch', async () => providerResponse);
  assert.equal((await listTransactions()).status, 409);
  assert.equal(fetch.mock.callCount(), 0);
  authorized = true;
  const denied = await listTransactions();
  assert.equal(denied.status, 409);
  assert.doesNotMatch(await denied.text(), /private provider detail/);
  providerResponse = Response.json({ data: [] });
  const empty = await listTransactions();
  assert.equal(empty.status, 200);
  assert.deepEqual((await empty.json()).data, { profiles: [], profileId: null, page: 1, hasNext: false, loops: [] });
  providerResponse = Response.json({ error: 'private provider detail' });
  const malformed = await listTransactions();
  assert.equal(malformed.status, 502);
  assert.doesNotMatch(await malformed.text(), /private provider detail/);
});

test('a cardless trial can be paused without appearing canceled or eligible for a fresh checkout', async () => {
  const f = fixture();
  f.tables.audit_logs.push({ owner_id: owner, entity_type: 'billing', action: 'STRIPE_CUSTOMER', metadata: { customerId: 'cus_pause_fixture' } });
  let data = [{ status: 'canceled' }, { status: 'paused' }];
  f.stubs['@/lib/stripe/config'] = {
    isStripeConfigured: () => true,
    getStripe: () => ({
      customers: { retrieve: async () => ({ metadata: { ownerId: owner } }) },
      subscriptions: { list: async () => ({ has_more: false, data }) },
    }),
  };
  const { readSubscriptionStatus } = f.load('lib/billing/read-subscription.ts');
  assert.equal((await readSubscriptionStatus(owner)).status, 'paused');
  data = [...data, { status: 'active' }];
  assert.equal((await readSubscriptionStatus(owner)).status, 'active');
  const { checkoutIsEligible } = f.load('lib/billing/verification.ts');
  assert.equal(checkoutIsEligible({ status: 'complete', payment_status: 'no_payment_required', mode: 'subscription', subscription: { status: 'paused' } }), false);
});
test('new accounts never inherit sample users, team, API keys, MFA or paid status',()=>{const d=fixture().load('lib/settings/defaults.ts').DEFAULT_SETTINGS;assert.equal(d.profile.fullName,'');assert.equal(d.profile.phone,'');assert.deepEqual(d.team,[]);assert.deepEqual(d.apiKeys,[]);assert.equal(d.security.twoFactorEnabled,false);assert.equal(d.billing.subscriptionStatus,'none')});
test('Brand Kit validates links, colors, images and isolated storage paths',()=>{const {BrandKitSchema,ownedBrandPath,imageFileValid}=fixture().load('lib/settings/brand-kit.ts');assert.equal(BrandKitSchema.safeParse({website:'javascript:alert(1)'}).success,false);assert.equal(BrandKitSchema.safeParse({primaryColor:'red'}).success,false);assert.equal(ownedBrandPath('a','b/branding/file.png'),false);assert.equal(ownedBrandPath('a','a/branding/../file.png'),false);assert.equal(ownedBrandPath('a','a/branding/%2e%2e/file.png'),false);assert.equal(ownedBrandPath('a',`a/branding/${id(40)}.png`),true);assert.equal(imageFileValid('image/png',new Uint8Array([137,80,78,71,13,10,26,10])),true);assert.equal(imageFileValid('image/png',new TextEncoder().encode('<svg>')),false)});
test('onboarding uses configuration evidence and does not assume providers are verified',()=>{const {emptyBrandKit,onboardingSteps}=fixture().load('lib/settings/brand-kit.ts');const base={kit:emptyBrandKit(),profileComplete:false,hasLender:false,hasTitle:false,twilioVerified:false,googleVerified:false,campaigns:0,contacts:0};assert.equal(onboardingSteps(base).filter(s=>s.done).length,0);const rows=onboardingSteps({...base,profileComplete:true,campaigns:1,contacts:1});assert.equal(rows.filter(s=>s.done).length,3);assert.equal(rows.find(s=>s.id==='twilio').done,false);assert.equal(rows.find(s=>s.id==='google').done,false)});
function settingsFixture(){const f=fixture();f.stubs['@clerk/nextjs/server']={auth:async()=>({userId:owner}),clerkClient:async()=>({users:{getUser:async()=>({emailAddresses:[{emailAddress:'owned@example.test'}],firstName:'Owned',lastName:'User',imageUrl:'',twoFactorEnabled:true}),updateUser:async()=>({})}})};f.stubs['@/lib/billing/read-subscription']={readSubscriptionStatus:async()=>({verified:true,status:'none'})};f.stubs['@/lib/settings/live-integration-status']={applyLiveIntegrationStatus:async(_o,rows)=>rows.map(r=>({...r,connected:false}))};f.stubs['@/lib/billing/plan-limits']={getPlanUsage:async()=>null};return f;}
test('Settings API validates timezone and rejects foreign brand images before writes',async()=>{const f=settingsFixture(),d=f.load('lib/settings/defaults.ts').DEFAULT_SETTINGS;d.profile.fullName='Owned';const r=f.load('app/api/settings/route.ts');const call=settings=>r.POST(new Request('https://qa/settings',{method:'POST',body:JSON.stringify({settings})}),{});assert.equal((await call({...d,profile:{...d.profile,timezone:'Fake/Timezone'}})).status,400);const kit=f.load('lib/settings/brand-kit.ts').emptyBrandKit();assert.equal((await call({...d,brandKit:{...kit,logoPath:'foreign/branding/logo.png'}})).status,400)});
test('Settings cannot grant paid subscription through a profile save and CAS conflicts are reported',async()=>{const f=settingsFixture(),d=f.load('lib/settings/defaults.ts').DEFAULT_SETTINGS;d.profile.fullName='Owned';d.billing.subscriptionStatus='active';d.billing.planName='Forged plan';let args;f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.rpc=async(name,input)=>{args=input;return {data:input.p_settings,error:null}};const r=f.load('app/api/settings/route.ts');const request=()=>new Request('https://qa/settings',{method:'POST',body:JSON.stringify({settings:d})});assert.equal((await r.POST(request(),{})).status,200);assert.equal(args.p_owner,owner);assert.equal(args.p_settings.billing.subscriptionStatus,'none');f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.rpc=async()=>({error:{message:'SETTINGS_CONFLICT'}});assert.equal((await r.POST(request(),{})).status,409)});
test('Settings reads only owned records and returns actual provider MFA',async()=>{const f=settingsFixture();f.tables.audit_logs=[{id:id(3),owner_id:'foreign',action:'SETTINGS_SAVED',entity_type:'user_settings',created_at:'2026-10-22',metadata:{settings:{profile:{fullName:'Private'}}}}];const r=f.load('app/api/settings/route.ts');const response=await r.GET(new Request('https://qa/settings'),{});assert.equal(response.status,200);const j=await response.json();assert.equal(j.settings.profile.fullName,'Owned User');assert.equal(j.settings.security.twoFactorEnabled,true);assert.equal(JSON.stringify(j).includes('Private'),false)});
test('brand image upload validates actual decoded image, authentication and private owner path',async()=>{const f=fixture();const writes=[];f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.storage={from:bucket=>({upload:async(path)=>{writes.push({bucket,path});return {error:null}},createSignedUrl:async(path)=>({data:{signedUrl:'https://qa.example.test/signed/'+path},error:null})})};const r=f.load('app/api/settings/brand-kit/assets/route.ts');const request=bytes=>{const form=new FormData();form.append('file',new File([bytes],'image.png',{type:'image/png'}));return new Request('https://qa/settings/brand-kit/assets',{method:'POST',body:form})};assert.equal((await r.POST(request(new Uint8Array([137,80,78,71,13,10,26,10])),{})).status,400);assert.equal(writes.length,0);const bytes=await require('sharp')({create:{width:2,height:2,channels:3,background:'#a77b58'}}).png().toBuffer();assert.equal((await r.POST(request(bytes),{})).status,200);assert.equal(writes[0].bucket,'brand-assets');assert.ok(writes[0].path.startsWith(owner+'/branding/'));f.actor(null);assert.equal((await r.POST(request(bytes),{})).status,401);assert.equal(writes.length,1)});
test('workspace ownership cannot be reassigned through Settings roster data',async()=>{const f=settingsFixture(),d=f.load('lib/settings/defaults.ts').DEFAULT_SETTINGS;d.profile.fullName='Owned';d.team=[{id:'foreign-owner',name:'Foreign',email:'foreign@example.test',role:'owner',status:'active'}];const r=f.load('app/api/settings/route.ts');const response=await r.POST(new Request('https://qa/settings',{method:'POST',body:JSON.stringify({settings:d})}),{});assert.equal(response.status,403)});
test('read-only billing verification checks Stripe customer ownership and never modifies a subscription',async()=>{const f=fixture();let listed=0;const customer={id:'cus_synthetic',metadata:{ownerId:owner}};f.tables.audit_logs.push({id:id(90),owner_id:owner,entity_type:'billing',action:'STRIPE_CUSTOMER',created_at:'2026-10-23T12:00:00Z',metadata:{customerId:customer.id}});f.stubs['@/lib/stripe/config']={isStripeConfigured:()=>true,getStripe:()=>({customers:{retrieve:async()=>customer},subscriptions:{list:async()=>{listed++;return {has_more:false,data:[{status:'trialing'}]}}}})};const {readSubscriptionStatus}=f.load('lib/billing/read-subscription.ts');assert.equal((await readSubscriptionStatus(owner)).status,'trialing');customer.metadata.ownerId='foreign';assert.equal((await readSubscriptionStatus(owner)).verified,false);assert.equal(listed,1)});

test('missing settings RPC is identified without a fallback write or billing grant',async()=>{
 const f=settingsFixture(),settings=f.load('lib/settings/defaults.ts').DEFAULT_SETTINGS;settings.profile.fullName='Synthetic Agent';
 f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.rpc=async()=>({error:{code:'PGRST202',message:'Function missing'}});
 const response=await f.load('app/api/settings/route.ts').POST(new Request('https://qa/settings',{method:'POST',body:JSON.stringify({settings})}),{});
 assert.equal(response.status,503);assert.equal((await response.json()).code,'settings_migration_required');
 assert.equal(f.tables.audit_logs.length,0);
});

test('missing private image bucket returns an actionable error without signing a nonexistent asset',async()=>{
 const f=fixture();let signed=0;
 f.stubs['@/lib/supabaseAdmin'].supabaseAdmin.storage={from:()=>({upload:async()=>({error:{message:'Bucket not found'}}),createSignedUrl:async()=>{signed++;return {data:{signedUrl:'https://example.test'}}}})};
 const bytes=await require('sharp')({create:{width:2,height:2,channels:3,background:'#a77b58'}}).png().toBuffer();
 const form=new FormData();form.append('file',new File([bytes],'headshot.png',{type:'image/png'}));
 const response=await f.load('app/api/settings/brand-kit/assets/route.ts').POST(new Request('https://qa/assets',{method:'POST',body:form}),{});
 assert.equal(response.status,503);assert.equal((await response.json()).code,'brand_storage_unavailable');assert.equal(signed,0);
});

test('saved approved branding reaches mortgage context and private signing remains owner-scoped across two synthetic accounts',async()=>{
 const f=settingsFixture(),db=f.stubs['@/lib/supabaseAdmin'].supabaseAdmin;
 let current=owner;
 f.stubs['@clerk/nextjs/server'].auth=async()=>({userId:current});
 f.stubs['@/lib/contacts/read-snapshot']={readContactSnapshot:async()=>[]};
 const signed=[];
 db.storage={from:()=>({createSignedUrl:async path=>{signed.push(path);return {data:{signedUrl:'https://assets.example.test/'+path},error:null}}})};
 db.rpc=async(name,p)=>{assert.equal(name,'save_subscriber_settings');f.tables.audit_logs.push({id:id(f.tables.audit_logs.length+500),owner_id:p.p_owner,action:'SETTINGS_SAVED',entity_type:'user_settings',created_at:new Date().toISOString(),metadata:{settings:p.p_settings}});return {data:p.p_settings,error:null}};
 const settingsRoute=f.load('app/api/settings/route.ts');
 for(const [actor,label] of [[owner,'Agent A'],['qa-other-owner','Agent B']]){
  current=actor;f.actor(actor);
  const settings=structuredClone(f.load('lib/settings/defaults.ts').DEFAULT_SETTINGS);settings.profile.fullName=label;
  settings.brandKit={...f.load('lib/settings/brand-kit.ts').emptyBrandKit(),agentName:label,businessName:'  Synthetic Coastal Realty  ',phone:'+1 555-010-0123',email:actor===owner?'a@example.test':'b@example.test',website:'https://example.test',licenseNumber:'TEST-LICENSE',headshotPath:actor+'/branding/'+id(40)+'.png',approved:true};
  assert.equal((await settingsRoute.POST(new Request('https://qa/settings',{method:'POST',body:JSON.stringify({settings})}),{})).status,200);
  const saved=await (await settingsRoute.GET(new Request('https://qa/settings'),{})).json();
  assert.equal(saved.settings.brandKit.businessName,'Synthetic Coastal Realty');assert.equal(saved.settings.brandKit.agentName,label);
  const context=await (await f.load('app/api/financing/context/route.ts').GET(new Request('https://qa/context'),{})).json();
  assert.equal(context.data.branding.name,label);assert.equal(context.data.branding.email,settings.brandKit.email);assert.equal(context.data.branding.license,'TEST-LICENSE');assert.ok(context.data.branding.headshot.includes(actor+'/branding/'));
 }
 assert.equal(signed.length,2);assert.ok(signed[0].startsWith(owner+'/branding/'));assert.ok(signed[1].startsWith('qa-other-owner/branding/'));
 f.actor(null);assert.equal((await settingsRoute.POST(new Request('https://qa/settings',{method:'POST',body:'{}'}),{})).status,401);
});


test('Stripe billing persists before profile completion without relaxing profile writes',async()=>{
 const f=settingsFixture(),settings=structuredClone(f.load('lib/settings/defaults.ts').DEFAULT_SETTINGS);
 settings.billing={...settings.billing,planId:'starter',planName:'Starter AI',monthlyPrice:65,subscriptionStatus:'trialing'};
 f.tables.audit_logs.push({id:id(992),owner_id:owner,action:'SETTINGS_SAVED',entity_type:'user_settings',created_at:'2026-12-22T20:00:00Z',metadata:{source:'stripe',settings}});
 f.stubs['@/lib/billing/read-subscription'].readSubscriptionStatus=async()=>({verified:true,status:'trialing'});
 const route=f.load('app/api/settings/route.ts');
 const response=await route.GET(new Request('https://qa/settings'),{});assert.equal(response.status,200);
 const read=await response.json();assert.equal(read.settings.profile.fullName,'Owned User');assert.equal(read.settings.billing.planId,'starter');assert.equal(read.settings.billing.planName,'Starter AI');assert.equal(read.settings.billing.monthlyPrice,65);assert.equal(read.settings.billing.subscriptionStatus,'trialing');
 const invalid=await route.POST(new Request('https://qa/settings',{method:'POST',body:JSON.stringify({settings})}),{});assert.equal(invalid.status,400);
});
