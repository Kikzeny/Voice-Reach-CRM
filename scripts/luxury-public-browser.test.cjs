const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const routes=["lead-management","pipeline-management","automated-follow-up","campaign-builder","text-automation","email-automation","client-email-updates","ringless-voicemail","voice-studio","lead-reactivation","calendar-and-tasks","notes-and-strategy","property-finder","mortgage-calculator","ai-assistant","analytics","notifications","automation-workflows","google-calendar","dotloop-integration"];
(async()=>{const base=process.env.PUBLIC_REVIEW_URL||"http://127.0.0.1:3000",baseline=process.env.LUXURY_BASELINE==="1",out="docs/public-feature-workflow/luxury-correction/"+(baseline?"before":"after");fs.mkdirSync(out,{recursive:true});const b=await chromium.launch({args:["--no-sandbox"]});const rows=[];try{for(const width of [1440,1366,1280,768,390]){const height=width===1366?768:width===1280?800:900;const c=await b.newContext({viewport:{width,height},deviceScaleFactor:2,reducedMotion:"reduce"});const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.route("**/api/**",r=>r.fulfill({status:200,body:"{}"}));for(const slug of ["",...routes]){const path=slug?"/features/"+slug:"/";assert.equal((await p.goto(base+path,{waitUntil:"networkidle"})).status(),200);await p.evaluate(()=>document.fonts.ready);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,path+" overflow");assert.equal(await p.locator(".feature-demo").count(),0);if(slug){assert.equal(await p.locator(".feature-editorial-photo img").count(),1);assert.equal(await p.locator(".feature-editorial-hero h1").count(),1);assert.ok(await p.locator(".feature-editorial-sections>section").count()>0);assert.equal(await p.locator(".feature-related a").count(),4);const image=p.locator(".feature-workspace figure img");await image.scrollIntoViewIfNeeded();await image.evaluate(img=>img.decode());const info=await image.evaluate(img=>({src:img.getAttribute("src"),natural:img.naturalWidth,display:img.getBoundingClientRect().width}));if(!baseline)assert.ok(info.natural>=info.display*1.95,"High-density image sizing: "+slug);await p.evaluate(()=>scrollTo(0,0));const hero=await p.locator(".feature-editorial-hero").boundingBox();const title=await p.locator(".feature-editorial-hero h1").boundingBox();rows.push({slug,width,hero,title,sections:await p.locator(".feature-editorial-sections h2").allTextContents(),copy:await p.locator(".feature-editorial-hero").innerText(),photo:await p.locator(".feature-editorial-photo img").getAttribute("src"),capture:info});await p.evaluate(()=>scrollTo(0,0));}else if(!baseline){assert.equal(await p.locator(".home-feature-grid .features-capability").count(),9);assert.equal(await p.locator(".campaign-flow").count(),1);assert.equal(await p.locator("h1").innerText(),"More than a CRM.\nA complete business partner.");assert.equal(await p.getByText("More than a CRM.",{exact:false}).count(),1);assert.ok((await p.locator(".features-hero-photo").getAttribute("src")).includes("public-architectural-hero.webp"));}
await p.screenshot({path:out+"/"+(slug||"home")+"-"+width+".jpg",quality:90,fullPage:true});if(!baseline&&slug&&width===1440){for(const a of await p.locator(".feature-related a").all())assert.equal((await c.request.get(base+await a.getAttribute("href"))).status(),200);}}
if (!baseline && width === 390) {
  assert.equal((await p.goto(base + "/pricing")).status(), 200);
  const standard = p.getByRole("button", { name: "Standard CRM", exact: true });
  const ai = p.getByRole("button", { name: "CRM + AI", exact: true });
  const assertPricesFit = async (prices) => {
    const bounds = await p.getByRole("group", { name: "Subscription choice" }).boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(await p.locator("#pricing .approved-price strong").allTextContents(), prices);
  };
  assert.equal(await standard.getAttribute("aria-pressed"), "true");
  await assertPricesFit(["$49", "$99", "$199"]);
  await ai.click();
  assert.equal(await ai.getAttribute("aria-pressed"), "true");
  await assertPricesFit(["$65", "$115", "$215"]);
  assert.equal(await p.locator("#pricing a[href*='aiPlan=']").count(), 0);
  await standard.click();
  await p.getByRole("button", { name: "Yearly", exact: true }).click();
  await assertPricesFit(["$490", "$990", "$1990"]);
  assert.equal(await p.locator("#pricing a[href$='billing=yearly']").count(), 3);
  await ai.click();
  await assertPricesFit(["$65", "$115", "$215"]);
  await standard.click();
  assert.equal(await p.getByRole("button", {name:"Yearly", exact:true}).getAttribute("aria-pressed"), "true");
  await assertPricesFit(["$490", "$990", "$1990"]);
  assert.deepEqual(await p.locator("#pricing a[href*='billing=']").evaluateAll(links=>links.map(a=>a.getAttribute("href"))),
    ["starter","growth","pro"].map(plan=>"/sign-up?plan="+plan+"&billing=yearly"));
  console.log("PASS annual choice survives CRM + AI comparison");
  console.log("PASS mobile pricing toggle, prices, checkout guard and annual links at 390px");

  // MyARI software-marketing form: narrow browser acceptance; never submit.
  const consentPath = "/sms-consent/myari";
  assert.equal((await p.goto(base + consentPath)).status(), 200);
  const consent = p.getByRole("checkbox");
  const phone = p.getByRole("textbox", { name: "US mobile number" });
  await consent.waitFor({state:"visible"});
  assert.equal(await consent.isChecked(), false);
  const mobileFits = async () => {
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth > innerWidth), false, "MyARI consent horizontal overflow");
  };
  await mobileFits();
  await phone.fill("2025550101");
  await consent.check();
  assert.equal(await consent.isChecked(),true);
  await phone.fill("2025550102");
  assert.equal(await consent.isChecked(), false);
  assert.ok(await p.getByRole("button", {name:"Save preference"}).isVisible());
  assert.ok((await p.locator("form").innerText()).includes("Consent is optional"));
  assert.equal(await p.evaluate(()=>Boolean(window.fbq || window.gtag)),false);
  for (const suffix of ["/privacy","/terms"]) {
    assert.ok(await p.locator('a[href="'+consentPath+suffix+'"]').count()>0);
    assert.equal((await c.request.get(base+consentPath+suffix)).status(),200);
  }
  await phone.clear();
  await p.screenshot({path:out+"/myari-sms-consent-390.jpg",quality:90,fullPage:true});
  for(const suffix of ["/privacy","/terms"]) {
    assert.equal((await p.goto(base+consentPath+suffix)).status(),200);
    await mobileFits();
    await p.screenshot({path:out+"/myari-sms-consent"+suffix.replace("/","-")+"-390.jpg",quality:90,fullPage:true});
  }
  console.log("PASS MyARI consent and legal pages at 390px; optional unchecked, phone reset, links, no tracking, no submission");

}
assert.deepEqual(errors,[]);await c.close();console.log("PASS "+(baseline?"baseline":"corrected")+" homepage + 20 feature pages at "+width);}fs.writeFileSync(out+"/geometry.json",JSON.stringify(rows,null,2));}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});