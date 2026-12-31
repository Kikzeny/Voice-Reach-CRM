import { gmailPilotConfig } from "@/lib/integrations/gmail-pilot-config";
import { gmailConnectionStatus } from "@/lib/integrations/gmail-connection";
import { gmailPilotTransportConfigured } from "./gmail-pilot";
import { gmailPilotSequenceIssue, gmailPilotRecipientIssue } from "./gmail-campaign-policy";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export async function gmailCampaignAvailable(ownerId:string):Promise<boolean>{
  if(!gmailPilotTransportConfigured()||!gmailPilotConfig(ownerId))return false;
  try {return (await gmailConnectionStatus(ownerId)).state==="authorized";}catch{return false;}
}

// Always checks the authenticated owner's stored campaign and current contact.
// Selecting Gmail does not launch anything; launching requires a single enrolled
// recipient. Live tests use the existing scheduled run instead of regenerating it.
export async function gmailPilotCampaignReadiness(ownerId:string,campaignId:string,requireRecipient:boolean,selectedContactIds?:readonly string[]):Promise<{issue:string|null;recipientId?:string}>{
  const config=gmailPilotConfig(ownerId);
  if(!config||!await gmailCampaignAvailable(ownerId))return {issue:"Connect your Gmail and verify sending availability in Settings."};
  const steps=await supabaseAdmin.from("campaign_steps").select("type").eq("owner_id",ownerId).eq("campaign_id",campaignId).limit(2);
  if(steps.error)return {issue:"Campaign steps could not be verified."};
  const issue=gmailPilotSequenceIssue(steps.data??[]);if(issue)return {issue};
  if(!requireRecipient)return {issue:null};
  const enrolled=await supabaseAdmin.from("campaign_recipients").select("id,contact_id,eligibility_status,delivery_status").eq("owner_id",ownerId).eq("campaign_id",campaignId).or("delivery_status.is.null,delivery_status.neq.removed").limit(2);
  if(enrolled.error)return {issue:"Recipient enrollment could not be verified."};
  const recipients=enrolled.data??[];
  if(recipients.length!==1||recipients[0].eligibility_status!=="eligible")return {issue:"Select exactly one eligible authorized Gmail test recipient."};
  const recipient=recipients[0];
  if(selectedContactIds&&(selectedContactIds.length!==1||selectedContactIds[0]!==recipient.contact_id))return {issue:"Choose the existing authorized Gmail test recipient."};
  const contact=await supabaseAdmin.from("contacts").select("email").eq("owner_id",ownerId).eq("id",recipient.contact_id).maybeSingle();
  if(contact.error||!contact.data)return {issue:"Contact authorization could not be verified."};
  const recipientIssue=gmailPilotRecipientIssue(config.pilotAddress,[contact.data.email]);
  return recipientIssue?{issue:recipientIssue}:{issue:null,recipientId:recipient.id};
}
