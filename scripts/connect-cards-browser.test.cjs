/* Runs against the existing local Next build in the public visual CI job.
   No provider, CRM data, Clerk credentials, or remote browser service. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const origin = "http://127.0.0.1:3000";
const root = path.resolve(__dirname, "..");
const output = path.join(root, "docs/public-feature-workflow/connect-cards");
fs.mkdirSync(output,{recursive:true});
const pilot = "/connect-cards/kikrealty.html";
const now = new Date("2026-12-29T16:00:00Z");

async function main(){
 const browser = await chromium.launch({headless:true});
 try {
  for(const [width,height] of [[360,800],[390,844],[1280,900]]){
   const ctx = await browser.newContext({viewport:{width,height},timezoneId:"America/New_York"});
   const page=await ctx.newPage();const unexpected=[],errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   page.on("request",r=>{if(!r.url().startsWith(origin+"/"))unexpected.push(r.url())});
   await page.clock.install({time:now});
   const response=await page.goto(origin+pilot);assert.equal(response.status(),200);
   const headers=response.headers();
   assert.match(headers["content-security-policy"],/connect-src 'none'/);
   assert.equal(headers["referrer-policy"],"no-referrer");
   assert.match(headers["x-robots-tag"],/noindex/);
   await page.locator(".door").first().waitFor();
   assert.equal(await page.locator("h1").innerText(),"Cheers to");
   assert.equal(await page.locator(".door").count(),4);
   assert.equal(await page.locator(".door:disabled").count(),3);
   await page.locator(".door").first().click();
   assert.equal(await page.locator(".detail").count(),1);
   assert.equal(await page.locator(".detail a").getAttribute("href"),"sms:+12153596910");
   await page.locator(".language").click();
   assert.equal(await page.locator("html").getAttribute("lang"),"es");
   assert.match(await page.locator(".door").first().innerText(),/Un deseo para ti/);
   assert.equal(await page.locator("a.cta").getAttribute("href"),"sms:+12153596910");
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.locator(".language").click();
   if(width!==360)await page.screenshot({path:path.join(output,`pilot-${width}.png`),fullPage:true,animations:"disabled"});
   await page.clock.setFixedTime(new Date("2027-01-01T05:00:00Z"));
   await page.reload();await page.locator(".door").first().waitFor();
   assert.equal(await page.locator(".door:disabled").count(),0);
   for(let i=0;i<4;i++) await page.locator(".door").nth(i).click();
   assert.equal(await page.locator(".detail").count(),4);
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
   await ctx.close();
  }
  // Render the actual creator component with an inert fictional Clerk hook.
  // The iframe still loads the actual production-built local Next static route.
  const bundle=await esbuild.build({
    stdin:{contents:`import React from "react";import {createRoot} from "react-dom/client";import {CardCreator} from "./components/connect-cards/card-creator";createRoot(document.getElementById("root")).render(<CardCreator />);`,resolveDir:root,loader:"tsx",sourcefile:"creator-fixture.tsx"},
    tsconfig:path.join(root,"tsconfig.json"),bundle:true,write:false,outfile:"fixture.js",jsx:"automatic",
    plugins:[{name:"fictional-clerk",setup(build){
       build.onResolve({filter:/^@clerk\/nextjs$/},()=>({path:"fictional-clerk",namespace:"fixture"}));
       build.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:'export function useUser(){return {isLoaded:true,user:{id:"fictional-non-founder"}}}',loader:"js"}));
    }}],
  });
  const js=bundle.outputFiles.find(x=>x.path.endsWith(".js")).text;
  const css=bundle.outputFiles.find(x=>x.path.endsWith(".css")).text;
  for(const width of [390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:"America/New_York"});
   await ctx.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async s=>{window.__copied=s}}}));
   const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.clock.install({time:now});
   await page.route(origin+"/__card-fixture",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/__card-fixture.css"><div id="root"></div><script src="/__card-fixture.js"></script>'}));
   await page.route(origin+"/__card-fixture.js",route=>route.fulfill({contentType:"text/javascript",body:js}));
   await page.route(origin+"/__card-fixture.css",route=>route.fulfill({contentType:"text/css",body:css}));
   await page.goto(origin+"/__card-fixture");
   await page.getByRole("heading",{name:"Customize your card"}).waitFor();
   assert(await page.getByRole("button",{name:"Copy link",exact:true}).isDisabled());
   await page.getByLabel("Your public professional name").fill("Fictional Agent");
   await page.getByLabel("Business / brokerage").fill("Fictional Brokerage");
   await page.getByLabel("Public business phone").fill("+12025550100");
   await page.getByLabel("Occasion").selectOption("anniversary");
   await page.getByLabel("Language").selectOption("es");
   await page.getByLabel("Color palette").selectOption("midnight");
   const link=await page.getByLabel("Shareable card link").inputValue();
   assert(link.startsWith(origin+"/connect-cards/card.html#v1."));
   await page.getByRole("button",{name:"Copy link",exact:true}).click();
   assert.equal(await page.evaluate(()=>window.__copied),link);
   const frame=page.frameLocator("iframe");
   await frame.getByRole("heading",{name:"Dulce hogar"}).waitFor();
   assert.equal(await frame.locator("a.cta").getAttribute("href"),"sms:+12025550100");
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:path.join(output,`creator-${width}.png`),fullPage:true,animations:"disabled"});
   await page.getByLabel("Public business phone").fill("javascript:alert(1)");
   assert(await page.getByRole("button",{name:"Copy link",exact:true}).isDisabled());
   await page.goto(origin+"/connect-cards/card.html#v1.%");
   await page.locator(".unavailable").waitFor();assert.equal(await page.locator("a").count(),0);
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
  console.log("PASS: actual built Next static pages/CSP, 360/390/1280 card, date locks and all reveals, Spanish, no external requests; actual creator with fictional auth, valid copy/preview at 390/1280 and invalid input/refusal.");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
