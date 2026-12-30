import {supabaseAdmin} from '@/lib/supabaseAdmin';
import {gmailPilotConfig} from './gmail-pilot-config';
import {refreshGmailCredential,revokeGmailCredential,type GmailCredentialRow} from './gmail-oauth-candidate';
export async function gmailConnectionStatus(owner:string) {
  const config=gmailPilotConfig(owner);
  if(!config)return {state:'unavailable' as const,connected:false,canConnect:false,account:null};
  const r=await supabaseAdmin.from('integration_connections').select('account_label,expires_at,metadata').eq('owner_id',owner).eq('provider','gmail').maybeSingle();
  if(r.error)return {state:'unavailable' as const,connected:false,canConnect:false,account:null};
  if(!r.data)return {state:'not_connected' as const,connected:false,canConnect:true,account:null};
  const verified=r.data.account_label===config.pilotAddress.toLowerCase()&&r.data.metadata?.verified_email===true;
  return {state:verified?'authorized' as const:'reconnect' as const,connected:verified,canConnect:false,account:verified?r.data.account_label:null};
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
  return {ownerId:owner,address:row.account_label,verified:true,scopes:row.scopes,accessToken:refreshed.accessToken};
}
export async function disconnectGmail(owner:string) {
  const config=gmailPilotConfig(owner);if(!config)throw Error('Gmail disconnect unavailable.');
  const row=await ownedRow(owner);if(!row)return {disconnected:true,revoked:true};
  // Removing the exact credential first prevents future dispatch. Never delete CRM data.
  const deleted=await supabaseAdmin.from('integration_connections').delete().eq('owner_id',owner).eq('provider','gmail').eq('id',row.id).eq('updated_at',row.updated_at).eq('access_token',row.access_token).select('id').maybeSingle();
  if(deleted.error||!deleted.data)throw Error('Connection changed. Refresh settings and retry.');
  let revoked=false;try{revoked=await revokeGmailCredential(config,owner,row,fetch);}catch{/* local disconnect remains effective */}
  return {disconnected:true,revoked};
}
