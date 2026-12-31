import {gmailPilotConfig} from '@/lib/integrations/gmail-pilot-config';
import {verifiedGmailMailbox} from '@/lib/integrations/gmail-connection';
import {supabaseAdmin} from '@/lib/supabaseAdmin';
import {authorizeLiveOutbound} from './send-authorization';
import {emailSuppressionIssue,normalizeEmailDestination} from './email-suppression-candidate';
import {sendGmailMailboxCandidate} from './gmail-mailbox-candidate';
import {gmailPilotRequestIssue,renderGmailText} from './gmail-pilot-policy';
import type {ProviderAdapter} from './types';
export function gmailPilotTransportConfigured(){return process.env.GMAIL_PILOT_SEND_ENABLED==='true'&&process.env.DELIVERY_EVIDENCE_ENABLED==='true';}
export const gmailPilotProvider:ProviderAdapter={id:'gmail',label:'Connected Gmail (pilot)',channels:['email'],async send(request){
 const owner=request.ownerId??'';const config=gmailPilotConfig(owner);
 const issue=gmailPilotRequestIssue(request,config?{owner:config.pilotOwner,address:config.pilotAddress}:null,gmailPilotTransportConfigured());
 if(issue)return {ok:false,status:'blocked',error:issue};
 try{
  const suppressed=await emailSuppressionIssue((name,args)=>supabaseAdmin.rpc(name,args),owner,request.to);if(suppressed)return {ok:false,status:'blocked',error:suppressed};
  // The registry must already have reserved this exact logical message for this owner.
  const ledger=await supabaseAdmin.from('outbound_messages').select('id').eq('owner_id',owner).eq('logical_key',request.idempotencyKey!).eq('provider','gmail').eq('channel','email').eq('contact_id',request.contactId!).eq('email_destination',normalizeEmailDestination(request.to)!).eq('submission_status','pending').maybeSingle();
  if(ledger.error||!ledger.data)return {ok:false,status:'blocked',error:'Delivery evidence is unavailable. No message was submitted.'};
  const mailbox=await verifiedGmailMailbox(owner);const body=request.body??'';
  return await sendGmailMailboxCandidate(mailbox,{ownerId:owner,to:request.to,subject:request.subject??'',text:body,html:renderGmailText(body)},async()=>{
    const issues=await authorizeLiveOutbound(request);const blocked=await emailSuppressionIssue((name,args)=>supabaseAdmin.rpc(name,args),owner,request.to);return !issues.length&&!blocked&&gmailPilotTransportConfigured()&&await mailbox.stillCurrent();
  },fetch);
 }catch{return {ok:false,status:'blocked',error:'Gmail could not be verified. Reconnect or review sending eligibility.'};}
}};
