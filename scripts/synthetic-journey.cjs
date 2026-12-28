const {chromium}=require("playwright"), esbuild=require("esbuild"), assert=require("node:assert/strict"), fs=require("node:fs"),path=require("node:path");
(async()=>{
const root=process.cwd(), adapters=path.join(root,"scripts/contacts-browser");
const bundle=(contents,stub="scripts/contacts-browser/stubs.jsx")=>esbuild.buildSync({stdin:{contents,loader:"jsx",resolveDir:root},bundle:true,write:false,jsx:"automatic",loader:{".css":"empty"},define:{"process.env.NODE_ENV":'"development"',"process.env":"{}"},alias:{"next/server":adapters+"/server.jsx","next/link":adapters+"/link.jsx","next/image":adapters+"/image.jsx","next/navigation":path.resolve(stub),"@clerk/nextjs":path.resolve(stub)}}).outputFiles[0].text;
const app=bundle(`import {createRoot} from 'react-dom/client';import {LandingPricing} from './components/landing/landing-pricing';import {ClerkSignUp} from './components/auth/clerk-sign-up';createRoot(document.querySelector('#root')).render(location.pathname==='/pricing'?<LandingPricing/>:<ClerkSignUp/>);`,"scripts/synthetic-auth.jsx");
const settings=bundle("import './scripts/studio-browser-entry.jsx'");
const campaign=bundle("import './scripts/campaign-reliability/entry.jsx'","scripts/campaign-reliability/stubs.jsx");
let account=structuredClone(require('./campaign-audit/harness.cjs').fixture().load('lib/settings/defaults.ts').DEFAULT_SETTINGS);
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
try{
 const p=await b.newPage({viewport:{width:390,height:844}}),origin='http://localhost:9191',claims=[],errors=[];
 p.setDefaultTimeout(7000);
 p.on('pageerror',e=>{console.error('Page error',e.message);errors.push(e.message)});
 await p.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url()),s=url.pathname;
   if(url.origin!==origin)return r.abort();
   if(s==='/api/billing/start-trial'){claims.push(req.postDataJSON());return r.fulfill({json:{trialing:true,planId:claims.at(-1).planId}})}
   if(s==='/api/settings'){if(req.method()==='POST')account=req.postDataJSON().settings;return r.fulfill({json:{settings:account,email:'new@example.test',billingVerification:{verified:true,status:'trialing'}}})}
   if(s.startsWith('/api/'))return r.fulfill({json:{success:true,steps:[],kit:{},data:[]}});
   if(s==='/app.js'){const ref=req.headers().referer||'';return r.fulfill({contentType:'text/javascript',body:ref.includes('/dashboard/settings')?settings:ref.includes('/dashboard/campaigns')?campaign:app})}
   return r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div><script src="/app.js"></script>'})
 });
 for(const plan of ['starter','growth','pro'])for(const billing of ['monthly','yearly']){
  await p.goto(origin+'/pricing');
  if(billing==='yearly')await p.getByRole('button',{name:/Yearly/}).click();
  await p.locator('a[href="/sign-up?plan='+plan+'&billing='+billing+'"]').click();
  await p.getByRole('button',{name:'Synthetic signup'}).click();
  await p.waitForFunction(()=>!localStorage.getItem('ari_pending_plan'));
  assert.deepEqual(claims.at(-1),{planId:plan,billingPeriod:billing});console.log('PASS signup',plan,billing);
 }
 assert.equal(claims.length,6);
 await p.goto(origin+'/dashboard/settings');
 const edit=p.getByRole('button',{name:'Edit profile',exact:true});
 await edit.click();const name=p.getByLabel('Full name',{exact:true});
 await name.fill('Synthetic Agent');
 await p.getByRole('button',{name:'Save changes',exact:true}).first().click();
 await p.getByRole('status').filter({hasText:'All changes saved'}).waitFor();
 assert.equal(account.profile.fullName,'Synthetic Agent');await p.reload();await edit.click();assert.equal(await name.inputValue(),'Synthetic Agent');console.log('PASS profile persistence');
 await p.goto(origin+'/dashboard/campaigns?new=1');
 await p.getByLabel('Campaign name').fill('First synthetic draft');
 await p.waitForFunction(()=>Object.values(JSON.parse(localStorage.getItem('qa-server')||'{}')).some(x=>x.snapshot.name==='First synthetic draft'));
 assert.equal(await p.evaluate(()=>window.__requests.some(r=>r.path==='/api/campaigns/builder')),false);
 assert.deepEqual(errors,[]);console.log('PASS first campaign persisted without activation');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
