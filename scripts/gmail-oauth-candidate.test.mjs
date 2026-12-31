import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {beginGmailAuthorization,completeGmailAuthorization,SEND_SCOPE} from '../lib/integrations/gmail-oauth-candidate.ts';
const c={clientId:'fixture-app',clientSecret:'fixture-secret',redirectUri:'https://example.test/api/integrations/gmail/callback',key:randomBytes(32),pilotOwner:'tenant-a',pilotAddress:'pilot@example.test'};
const now=Date.now();
const fixture=()=>{const s=beginGmailAuthorization(c,c.pilotOwner,now);const u=new URL(s.url);return {...s,state:u.searchParams.get('state'),u}};
const mock=(overrides={},profile={})=>{let calls=[];const fetcher=async(url,opts)=>{calls.push([url,opts]);return Response.json(url.includes('/token')?{access_token:'fixture-access',refresh_token:'fixture-refresh',scope:'openid https://www.googleapis.com/auth/userinfo.email '+SEND_SCOPE,expires_in:3600,...overrides}:{email:c.pilotAddress,email_verified:true,sub:'sub-a',...profile})};return {calls,fetcher}};
const complete=(s,m,owner=c.pilotOwner,state=s.state,time=now)=>completeGmailAuthorization(c,owner,s.cookie,state,'code',m.fetcher,time);
test('pilot and scope, PKCE, encrypted session',()=>{assert.throws(()=>beginGmailAuthorization(c,'tenant-b'));const s=fixture();assert.equal(s.u.origin,'https://accounts.google.com');assert.equal(s.u.searchParams.get('scope'),'openid email '+SEND_SCOPE);assert.equal(s.u.searchParams.get('code_challenge_method'),'S256');assert.ok(!s.cookie.includes(s.state));assert.ok(!s.url.includes(c.clientSecret));});
test('successful exchange bound to verified account, no clear credentials in persistence row',async()=>{const s=fixture(),m=mock();const row=await complete(s,m);assert.equal(row.owner_id,c.pilotOwner);assert.equal(row.provider,'gmail');assert.equal(row.account_label,c.pilotAddress);assert.equal(row.metadata.google_subject,'sub-a');assert.ok(!JSON.stringify(row).includes('fixture-access'));assert.ok(!JSON.stringify(row).includes('fixture-refresh'));assert.equal(createHash('sha256').update(m.calls[0][1].body.get('code_verifier')).digest('base64url'),s.u.searchParams.get('code_challenge'));assert.equal(m.calls[0][1].redirect,'error');});
test('cross tenant, state mismatch, expired state and tampering fail before token exchange',async()=>{const s=fixture(),m=mock();await assert.rejects(complete(s,m,'tenant-b'));await assert.rejects(complete(s,m,c.pilotOwner,'wrong'));await assert.rejects(complete(s,m,c.pilotOwner,s.state,now+601000));await assert.rejects(complete({...s,cookie:s.cookie+'A'},m));assert.equal(m.calls.length,0);});
test('wrong account or unverified email never persists',async()=>{for(const p of [{email:'other@example.test'},{email_verified:false},{sub:''}])await assert.rejects(complete(fixture(),mock({},p)));});
test('refuses missing or broad scopes and missing refresh token',async()=>{for(const t of [{scope:'openid email'},{scope:SEND_SCOPE+' https://mail.google.com/'},{refresh_token:''},{expires_in:-1}])await assert.rejects(complete(fixture(),mock(t)));});
test('HTTPS exact callback and no open redirect',()=>{for(const redirectUri of ['http://example.test/api/integrations/gmail/callback','https://example.test/elsewhere','https://example.test/api/integrations/gmail/callback?next=bad'])assert.throws(()=>beginGmailAuthorization({...c,redirectUri},c.pilotOwner));});

test('refresh preserves identity and scoped encrypted token; revoke targets existing credential',async()=>{
 const {refreshGmailCredential,revokeGmailCredential}=await import('../lib/integrations/gmail-oauth-candidate.ts');
 const row=await complete(fixture(),mock());
 const m=mock();const fresh=await refreshGmailCredential(c,c.pilotOwner,row,m.fetcher,now);assert.equal(fresh.accessToken,'fixture-access');assert.equal(fresh.patch,null);assert.equal(m.calls.length,0);
 const refresh=mock({access_token:'new-access',refresh_token:'new-refresh'});const updated=await refreshGmailCredential(c,c.pilotOwner,row,refresh.fetcher,now+3600000);assert.equal(updated.accessToken,'new-access');assert.ok(!JSON.stringify(updated.patch).includes('new-access'));assert.equal(refresh.calls[0][1].body.get('grant_type'),'refresh_token');assert.equal(refresh.calls[0][1].body.get('refresh_token'),'fixture-refresh');
 const revoked=[];assert.equal(await revokeGmailCredential(c,c.pilotOwner,row,async(url,opts)=>{revoked.push([url,opts]);return new Response(null,{status:200});}),true);assert.equal(revoked[0][0],'https://oauth2.googleapis.com/revoke');assert.equal(revoked[0][1].body.get('token'),'fixture-refresh');
 await assert.rejects(refreshGmailCredential(c,'tenant-b',row,m.fetcher));await assert.rejects(refreshGmailCredential(c,c.pilotOwner,{...row,account_label:'other@example.test'},m.fetcher));await assert.rejects(refreshGmailCredential(c,c.pilotOwner,row,mock({scope:SEND_SCOPE+' https://mail.google.com/'}).fetcher,now+3600000));
});


test('saved connection validates owner, account, scope, encrypted material and expiry without provider traffic',async()=>{
 const {gmailSavedCredentialUsable}=await import('../lib/integrations/gmail-oauth-candidate.ts');
 const row=await complete(fixture(),mock());
 assert.equal(gmailSavedCredentialUsable(c,c.pilotOwner,row),true);
 for(const change of [{owner_id:'tenant-b'},{account_label:'other@example.test'},{scopes:['openid']},{scopes:[SEND_SCOPE,'https://mail.google.com/']},{access_token:'plaintext'},{refresh_token:null},{refresh_token:'invalid'},{expires_at:'invalid'},{metadata:{verified_email:true,google_subject:'wrong-sub'}}])
   assert.equal(gmailSavedCredentialUsable(c,c.pilotOwner,{...row,...change}),false);
 assert.equal(gmailSavedCredentialUsable({...c,key:randomBytes(32)},c.pilotOwner,row),false);
 assert.equal(gmailSavedCredentialUsable(c,'tenant-b',row),false);
 // Expiration alone is renewable; provider refresh remains a separate dispatch gate.
 assert.equal(gmailSavedCredentialUsable(c,c.pilotOwner,{...row,expires_at:new Date(now-1000).toISOString()}),true);
});

test('dispatch snapshot rejects a deleted, replaced, changed or invalid credential before provider submission',async()=>{
 const {gmailCredentialSnapshotCurrent}=await import('../lib/integrations/gmail-oauth-candidate.ts');
 const row={...await complete(fixture(),mock()),id:'connection-a'};
 assert.equal(gmailCredentialSnapshotCurrent(c,c.pilotOwner,row,row),true);
 for(const current of [null,{...row,id:'connection-b'},{...row,updated_at:new Date(now+1).toISOString()},{...row,access_token:'different'},{...row,refresh_token:null},{...row,owner_id:'other'},{...row,scopes:['openid']}])assert.equal(gmailCredentialSnapshotCurrent(c,c.pilotOwner,row,current),false);
});
test('shared-project disconnect never invokes Google-wide revocation and final dispatch checks the exact connection',async()=>{
 const {readFileSync}=await import('node:fs');
 const connection=readFileSync(new URL('../lib/integrations/gmail-connection.ts',import.meta.url),'utf8');
 const pilot=readFileSync(new URL('../lib/providers/gmail-pilot.ts',import.meta.url),'utf8');
 assert.doesNotMatch(connection,/revokeGmailCredential\s*\(/);
 assert.match(connection,/return \{disconnected:true,revoked:false\}/);
 assert.match(connection,/gmailCredentialSnapshotCurrent\(currentConfig,owner,snapshot,await ownedRow\(owner\)\)/);
 assert.match(pilot,/gmailPilotTransportConfigured\(\)&&await mailbox\.stillCurrent\(\)/);
});
