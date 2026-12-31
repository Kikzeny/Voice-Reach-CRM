import {supabaseAdmin} from '@/lib/supabaseAdmin';
import {gmailPilotConfig} from './gmail-pilot-config';
import {gmailSavedCredentialUsable,gmailCredentialSnapshotCurrent,refreshGmailCredential,type GmailCredentialRow} from './gmail-oauth-candidate';
export async function gmailConnectionStatus(owner:string) {
  const config=gmailPilotConfig(owner);
  if(!config)return {state:'unavailable' as const,connected:false,canConnect:false,account:null};
  let row:Awaited<ReturnType<typeof ownedRow>>;
  try {row=await ownedRow(owner);} catch {return {state:'unavailable' as const,connected:false,canConnect:false,account:null};}
  if(!row)return {state:'not_connected' as const,connected:false,canConnect:true,account:null};
  const usable=gmailSavedCredentialUsable(config,owner,row);
  return {state:usable?'authorized' as const:'reconnect' as const,connected:usable,canConnect:false,account:usable?row.account_label:null};
}
async function ownedRow(owner:string):Promise<(GmailCredentialRow&{id:string})|null> {
  const r=await supabaseAdmin.from('integration_connections').select('id,owner_id,provider,account_label,access_token,refresh_token,expires_at,scopes,metadata,updated_at').eq('owner_id',owner).eq('provider','gmail').maybeSingle();
  if(r.error)throw Error('Gmail connection is unavailable.');
  return r.data as (GmailCredentialRow&{id:string})|null;
}
export async function verifiedGmailMailbox(owner:string) {
  const config=gmailPilotConfig(owner);if(!config)throw Error('Gmail connection is unavailable.');
  const row=await ownedRow(owner);if(!row)throw Error('Connect Gmail.');
  const refreshed=await refreshGmailCredential(config,owner,row,fetch);
  if(refreshed.patch){const saved=await supabaseAdmin.from('integration_connections').update(refreshed.patch).eq('owner_id',owner).eq('provider','gmail').eq('id',row.id).eq('updated_at',row.updated_at).eq('access_token',row.access_token).select('id').maybeSingle();if(saved.error||!saved.data)throw Error('Gmail authorization changed. Retry from settings.');}
  const snapshot={...row,...(refreshed.patch??{})};
  const stillCurrent=async()=>{try{const currentConfig=gmailPilotConfig(owner);return Boolean(currentConfig&&gmailCredentialSnapshotCurrent(currentConfig,owner,snapshot,await ownedRow(owner)));}catch{return false;}};
  return {ownerId:owner,address:row.account_label,verified:true,scopes:snapshot.scopes,accessToken:refreshed.accessToken,stillCurrent};
}
export async function disconnectGmail(owner:string) {
  const config=gmailPilotConfig(owner);if(!config)throw Error('Gmail disconnect unavailable.');
  const row=await ownedRow(owner);if(!row)return {disconnected:true,revoked:false};
  // Removing the exact credential first prevents future dispatch. Never delete CRM data.
  const deleted=await supabaseAdmin.from('integration_connections').delete().eq('owner_id',owner).eq('provider','gmail').eq('id',row.id).eq('updated_at',row.updated_at).eq('access_token',row.access_token).select('id').maybeSingle();
  if(deleted.error||!deleted.data)throw Error('Connection changed. Refresh settings and retry.');
  // Google revocation is project-wide for the affected account. This pilot shares
  // a project with Calendar and sign-in; do not revoke their grants implicitly.
  // The exact local credential is gone; a separate project/review is needed before
  // offering an isolated Google-side revoke. No remote call is made here.
  return {disconnected:true,revoked:false};
}
