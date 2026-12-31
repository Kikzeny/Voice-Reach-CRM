// Server only: a separately configured, explicitly enabled pilot; never reuse Calendar credentials.
// Some secret-entry dialogs append an identical pasted value more than once.
// Collapse identical newline-separated copies only; mixed values or embedded
// whitespace are ambiguous and must fail closed, never choose one arbitrarily.
function singleCredential(raw:string|undefined):string|undefined {
  const parts=raw?.trim().split(/\r?\n/).map(part=>part.trim()).filter(Boolean);
  if(!parts?.length||parts.some(part=>part!==parts[0]||/\s/.test(part)))return undefined;
  return parts[0];
}
export function gmailPilotConfig(owner:string) {
  const clientId=singleCredential(process.env.GMAIL_OAUTH_CLIENT_ID);
  const clientSecret=singleCredential(process.env.GMAIL_OAUTH_CLIENT_SECRET);
  const expectedOwner=process.env.GMAIL_PILOT_OWNER_ID?.trim();
  const pilotAddress=process.env.GMAIL_PILOT_EMAIL?.trim();
  const base=process.env.APP_BASE_URL?.trim();
  const encodedKey=process.env.GMAIL_TOKEN_ENCRYPTION_KEY?.trim();
  if(process.env.GMAIL_PILOT_CONNECT_ENABLED!=='true'||!clientId||!clientSecret||!expectedOwner||owner!==expectedOwner||!pilotAddress||!base||!encodedKey) return null;
  const key=Buffer.from(encodedKey,'base64');
  let url:URL;try{url=new URL(base);}catch{return null;}
  if(key.length!==32||url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/') return null;
  if(clientId===singleCredential(process.env.GOOGLE_CLIENT_ID)) return null;
  return {clientId,clientSecret,key,pilotOwner:expectedOwner,pilotAddress,redirectUri:url.origin+'/api/integrations/gmail/callback'};
}
export const GMAIL_COOKIE='myari_gmail_pilot_state';
export const GMAIL_COOKIE_PATH='/api/integrations/gmail/callback';
