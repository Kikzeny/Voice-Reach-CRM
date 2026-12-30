// Server-only review candidate. Explicit pilot binding; no live routes or credentials.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
export const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const allowed = new Set(['openid','email','https://www.googleapis.com/auth/userinfo.email',SEND_SCOPE]);
const maxAge = 600_000;
type Config = { clientId:string; clientSecret:string; redirectUri:string; key:Buffer; pilotOwner:string; pilotAddress:string };
type Session = { owner:string; state:string; verifier:string; issued:number };
const norm = (v:unknown) => typeof v === 'string' ? v.trim().toLowerCase() : '';
const addressValid = (v:string) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v) && v.length <= 254;
const opaque = () => randomBytes(32).toString('base64url');
const safe = (v:unknown):v is string => typeof v === 'string' && v.length > 0 && v.length <= 8192 && /^[\x21-\x7e]+$/.test(v);
const aad = (owner:string, kind:string) => Buffer.from(JSON.stringify(['myari','gmail',owner,kind]));
function seal(key:Buffer, owner:string, kind:string, value:string) {
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(aad(owner,kind));
  const bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return ['gmail1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),bytes.toString('base64url')].join('.');
}
function open(key:Buffer, owner:string, kind:string, value:string) {
  const parts=value.split('.');
  if(parts.length!==4 || parts[0]!=='gmail1' || value.length>32768) throw Error('Reconnect Gmail.');
  const iv=Buffer.from(parts[1],'base64url'), tag=Buffer.from(parts[2],'base64url');
  if(iv.length!==12 || tag.length!==16) throw Error('Reconnect Gmail.');
  const decipher=createDecipheriv('aes-256-gcm',key,iv); decipher.setAAD(aad(owner,kind)); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(parts[3],'base64url')),decipher.final()]).toString('utf8');
}
function validate(c:Config, owner:string) {
  const u=new URL(c.redirectUri);
  if(!c.clientId || !c.clientSecret || c.key.length!==32 || !owner || owner!==c.pilotOwner || !addressValid(norm(c.pilotAddress)) || u.protocol!=='https:' || u.username || u.password || u.search || u.hash || u.pathname!=='/api/integrations/gmail/callback') throw Error('Gmail connection is not available for this workspace.');
}
export function beginGmailAuthorization(c:Config, owner:string, now=Date.now()) {
  validate(c,owner);
  const s:Session={owner,state:opaque(),verifier:opaque(),issued:now};
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:c.clientId,redirect_uri:c.redirectUri,response_type:'code',scope:['openid','email',SEND_SCOPE].join(' '),access_type:'offline',prompt:'consent select_account',state:s.state,code_challenge:createHash('sha256').update(s.verifier).digest('base64url'),code_challenge_method:'S256',login_hint:norm(c.pilotAddress)}).toString();
  return {url:url.toString(),cookie:seal(c.key,owner,'session',JSON.stringify(s))};
}
function callbackSession(c:Config, owner:string, cookie:string, state:string, now:number):Session {
  validate(c,owner); const s=JSON.parse(open(c.key,owner,'session',cookie)) as Session;
  if(!safe(state)||!safe(s.state)||!safe(s.verifier)||s.owner!==owner||!Number.isSafeInteger(s.issued)||s.issued>now||now-s.issued>maxAge||state.length!==s.state.length||!timingSafeEqual(Buffer.from(state),Buffer.from(s.state))) throw Error('Gmail authorization expired. Start again.');
  return s;
}
// Caller must consume the HttpOnly same-site session cookie before awaiting exchange;
// Google authorization codes are one-use. No callback receives owner or address from query parameters.
export async function completeGmailAuthorization(c:Config, owner:string, cookie:string, state:string, code:string, request:typeof fetch, now=Date.now()) {
  const s=callbackSession(c,owner,cookie,state,now); if(!safe(code)) throw Error('Gmail authorization did not complete.');
  const tokenResponse=await request('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,redirect_uri:c.redirectUri,grant_type:'authorization_code',code,code_verifier:s.verifier})});
  if(!tokenResponse.ok) throw Error('Gmail authorization did not complete.');
  const t=await tokenResponse.json() as Record<string,unknown>;
  const scopes=typeof t.scope==='string'?t.scope.split(/\s+/).filter(Boolean):[];
  if(!safe(t.access_token)||!safe(t.refresh_token)||typeof t.expires_in!=='number'||!Number.isInteger(t.expires_in)||t.expires_in<=0||t.expires_in>86400||!scopes.includes(SEND_SCOPE)||scopes.some(x=>!allowed.has(x))) throw Error('Google did not grant the required sending permission.');
  const info=await request('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!info.ok) throw Error('Google account could not be verified.');
  const profile=await info.json() as Record<string,unknown>; const email=norm(profile.email);
  if(profile.email_verified!==true||!safe(profile.sub)||!addressValid(email)||email!==norm(c.pilotAddress)) throw Error('Choose the authorized Gmail account for this workspace.');
  // Only encrypted credentials leave this boundary; exact owner/provider constraint at persistence.
  return {owner_id:owner,provider:'gmail',account_label:email,access_token:seal(c.key,owner,'access:'+profile.sub,t.access_token),refresh_token:seal(c.key,owner,'refresh:'+profile.sub,t.refresh_token),expires_at:new Date(now+t.expires_in*1000).toISOString(),scopes,metadata:{google_subject:profile.sub,verified_email:true},updated_at:new Date(now).toISOString()};
}
