import test from "node:test";
import assert from "node:assert/strict";
import { GMAIL_SEND_SCOPE, gmailRawEmail, sendGmailMailboxCandidate } from "../lib/providers/gmail-mailbox-candidate.ts";
const mailbox={ownerId:"tenant-a",address:"agent@example.test",verified:true,scopes:[GMAIL_SEND_SCOPE],accessToken:"synthetic-token"};
const message={ownerId:"tenant-a",to:"buyer@example.test",subject:"¡Feliz Año Nuevo! ✨",text:"Text / Español",html:"<p>Español</p>"};
test("one verified mailbox and recipient, bilingual multipart content, no blind copies",()=>{
  const raw=Buffer.from(gmailRawEmail(mailbox,message),"base64url").toString("utf8");
  assert.match(raw,/From: agent@example.test\r\nTo: buyer@example.test\r\nReply-To: agent@example.test/);
  assert.match(raw,/multipart\/alternative/);assert.match(raw,/text\/plain/);assert.match(raw,/text\/html/);
  assert.ok(raw.includes(Buffer.from(message.html).toString("base64")));
  assert.doesNotMatch(raw,/\r\n(?:Cc|Bcc):/i);
});
test("unverified, cross-tenant, missing permission, multiple recipients and header injection blocked before fetch",async()=>{
  const invalid=[
    [{...mailbox,verified:false},message],[{...mailbox,ownerId:"tenant-b"},message],
    [{...mailbox,scopes:[]},message],[mailbox,{...message,to:"a@example.test,b@example.test"}],
    [mailbox,{...message,subject:"hi\r\nBcc: c@example.test"}],
    [{...mailbox,address:"a@example.test\r\nBcc: c@example.test"},message],
    [mailbox,{...message,text:""}]
  ];
  for(const [m,r] of invalid) assert.equal((await sendGmailMailboxCandidate(m,r,async()=>true,()=>{throw Error("must not call");})).status,"blocked");
});
test("authorization false or unavailable never calls provider",async()=>{
  for(const gate of [async()=>false,async()=>{throw Error("private detail");}])
    assert.equal((await sendGmailMailboxCandidate(mailbox,message,gate,()=>{throw Error("must not call");})).status,"blocked");
});
test("verified narrow send to authenticated mailbox API with accepted receipt only",async()=>{
  let calls=0;
  const r=await sendGmailMailboxCandidate(mailbox,message,async()=>true,async(url,init)=>{
    calls++;assert.equal(url,"https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    assert.equal(init.method,"POST");assert.equal(init.redirect,"error");
    assert.equal(init.headers.Authorization,"Bearer synthetic-token");
    assert.ok(JSON.parse(init.body).raw);
    return Response.json({id:"synthetic-provider-reference",threadId:"private-not-returned"});
  });
  assert.equal(calls,1);assert.deepEqual(r,{ok:true,status:"sent",providerMessageId:"synthetic-provider-reference"});
});
test("provider denial/limit fails closed, no automatic retry or provider response disclosure",async()=>{
  for(const status of [401,403,429,400,408,503]){
    let calls=0;
    const r=await sendGmailMailboxCandidate(mailbox,message,async()=>true,async()=>{calls++;return new Response("raw confidential provider body",{status});});
    assert.equal(calls,1);assert.equal(r.ok,false);assert.ok(!JSON.stringify(r).includes("confidential"));
    assert.equal(r.status,[401,403,429].includes(status)?"blocked":"failed");
    assert.deepEqual(r.rawResponse,{code:status});
    if(status===503||status===408)assert.equal(r.uncertain,true);
    if(status===400)assert.equal(r.uncertain,false);
  }
});
test("network or missing accepted id is uncertain; cannot claim send or silently retry",async()=>{
  for(const request of [async()=>{throw Error("secret");},async()=>Response.json({}),async()=>new Response("not json")]){
    const r=await sendGmailMailboxCandidate(mailbox,message,async()=>true,request);
    assert.equal(r.ok,false);assert.equal(r.uncertain,true);assert.ok(!JSON.stringify(r).includes("secret"));
  }
});

const logo={contentId:"logo@myari.test",mimeType:"image/png",contentBase64:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX2sAAAAASUVORK5CYII="};
const rich={...message,html:'<p>Español</p><img src="cid:logo@myari.test" alt="Logo">',inlineImages:[logo]};
test("reviewed CID asset is encoded inside HTML-related part with plain-text alternative",()=>{
  const raw=Buffer.from(gmailRawEmail(mailbox,rich),"base64url").toString("utf8");
  assert.match(raw,/multipart\/alternative/);assert.match(raw,/multipart\/related; type="text\/html"/);
  assert.match(raw,/Content-Type: image\/png\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: inline\r\nContent-ID: <logo@myari.test>/);
  assert.ok(raw.includes(logo.contentBase64.slice(0,76)));
  assert.ok(raw.includes(Buffer.from(rich.html).toString("base64").slice(0,76)));
  assert.equal((raw.match(/Content-ID:/g)||[]).length,1);
});
test("broken, unsafe, duplicate, unreferenced or oversized inline assets block before provider",async()=>{
  const invalid=[
    {...rich,inlineImages:[]},
    {...rich,inlineImages:[logo,logo]},
    {...rich,html:message.html},
    {...rich,inlineImages:[{...logo,contentId:"logo@myari.test\r\nBcc: victim@example.test"}]},
    {...rich,inlineImages:[{...logo,mimeType:"image/svg+xml"}]},
    {...rich,inlineImages:[{...logo,mimeType:"image/jpeg"}]},
    {...rich,inlineImages:[{...logo,contentBase64:"not!base64"}]},
    {...rich,inlineImages:[{...logo,contentBase64:Buffer.alloc(2*1024*1024+1).toString("base64")}]},
    {...rich,html:'<img src="cid:logo@myari.test"><img src="cid:missing@myari.test">'},
  ];
  for(const r of invalid){
    assert.equal(gmailRawEmail(mailbox,r),null);
    assert.equal((await sendGmailMailboxCandidate(mailbox,r,async()=>true,()=>{throw Error("must not call");})).status,"blocked");
  }
});
