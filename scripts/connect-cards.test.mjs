import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {themes,palettes,pilot,normalizeCard,encodeCard,decodeCard,addDays,dayKey,available,smsHref} from "../public/connect-cards/model.js";
assert.equal(Object.keys(themes).length,6);
for (const occasion of Object.keys(themes)) for(const language of ["en","es"]) for(const palette of palettes){
 const c={...pilot,occasion,language,palette,name:"Zoë Álvarez",business:"Test & Co"};
 assert.deepEqual(decodeCard(encodeCard(c)),c);
 assert.equal(themes[occasion][language][2].length,8);
}
assert.equal(addDays(pilot.start,3),"2027-01-01");
assert.equal(addDays("2028-02-28",1),"2028-02-29");
assert.equal(dayKey(new Date("2026-12-30T04:59:59Z"),true),"2026-12-29");
assert.equal(available("2026-12-30",new Date("2026-12-30T04:59:59Z"),true),false);
assert.equal(available("2026-12-30",new Date("2026-12-30T05:00:00Z"),true),true);
for(const bad of [null,{},[],{...pilot,name:"<script>alert(1)</script>"},{...pilot,business:"https://example.com"},{...pilot,phone:"javascript:alert(1)"},{...pilot,phone:"+15551234567?body=bad"},{...pilot,occasion:"__proto__"},{...pilot,occasion:{}},{...pilot,palette:"other"},{...pilot,start:"2026-02-30"},{...pilot,name:"a".repeat(61)}]) assert.equal(encodeCard(bad),null);
for(const bad of ["","#v1.%","#v1."+encodeURIComponent("{}"),"#v1."+ "a".repeat(3000),"#v2.test"]) assert.equal(decodeCard(bad),null);
assert.equal(smsHref(pilot.phone),"sms:+12153596910");
assert.equal(smsHref("javascript:alert(1)"),null);
assert.equal(normalizeCard({...pilot,phone:"+1 (215) 359-6910"}).phone,pilot.phone);
const renderer=readFileSync(new URL("../public/connect-cards/card.js",import.meta.url),"utf8");
assert.doesNotMatch(renderer,/innerHTML|fetch\s*\(|localStorage|sessionStorage|sendBeacon|XMLHttpRequest/);
const html=readFileSync(new URL("../public/connect-cards/kikrealty.html",import.meta.url),"utf8");
assert.match(html,/data-pilot="true"/);assert.match(html,/noindex,nofollow/);
console.log("PASS: 36 bilingual theme/palette combinations, encoding, invalid inputs, midnight/date boundaries, SMS target and no storage/network/HTML injection.");

// Exercise actual renderer event handlers in an inert DOM fixture, no browser/network.
const {runInNewContext}=await import("node:vm");
const model=await import("../public/connect-cards/model.js");
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attributes={};}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attributes[k]=v}
 focus(){}
 querySelector(selector){const n=selector.match(/data-door="(\d)"/)?.[1];return walk(this,x=>n!==undefined?x.dataset.door===n:x.className===selector.slice(1))[0]}
}
function walk(el, fn){return [el,...el.children.flatMap(c=>walk(c,fn))].filter(fn)}
function mount(isPilot,fragment){
 const root=new Element("main"),body=new Element("body"),docEl=new Element("html");
 if(isPilot)body.dataset.pilot="true";
 const document={body,documentElement:docEl,querySelector:()=>root,createElement:tag=>new Element(tag),addEventListener(){}};
 class FixedDate extends Date {constructor(...args){super(...(args.length?args:["2026-12-29T16:00:00Z"]))}}
 runInNewContext(renderer.replace(/^import.*\n/,""),{...model,document,window:{addEventListener(){}},location:{hash:fragment},Date:FixedDate,Intl,setInterval(){},console});
 return {root,docEl};
}
const fixture=mount(true,"");
const btns=()=>walk(fixture.root,x=>x.className==="door");
assert.equal(btns().length,4);assert.equal(btns().filter(b=>b.disabled).length,3);
btns()[0].onclick();
assert.equal(walk(fixture.root,x=>x.className==="detail").length,1);
assert.equal(walk(fixture.root,x=>x.className==="inline-cta")[0].href,"sms:+12153596910");
walk(fixture.root,x=>x.className==="language")[0].onclick();
assert.equal(fixture.docEl.lang,"es");
assert.equal(walk(fixture.root,x=>x.className==="door-label")[0].textContent,"Un deseo para ti");
btns()[0].onclick();assert.equal(walk(fixture.root,x=>x.className==="detail").length,0);
const spanish=mount(false,encodeCard({...pilot,name:"Fictional Agent",business:"Fictional Brokerage",phone:"+12025550100",language:"es",occasion:"anniversary"}));
assert.equal(walk(spanish.root,x=>x.tagName==="h1")[0].textContent,"Dulce hogar");
assert.equal(walk(spanish.root,x=>x.className==="cta")[0].href,"sms:+12025550100");
const invalid=mount(false,"#v1.%");
assert.equal(walk(invalid.root,x=>x.className==="unavailable").length,1);
assert.equal(walk(invalid.root,x=>x.tagName==="a").length,0);
console.log("PASS: inert actual renderer DOM fixture — pilot lock, reveal/collapse, Spanish toggle, correct SMS link, subscriber card, invalid link closes without actions.");
