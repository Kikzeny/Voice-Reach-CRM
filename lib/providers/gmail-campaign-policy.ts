// Restricted release pilot: exactly one email step and one owner-approved inbox.
export const GMAIL_PILOT_CAMPAIGN_ISSUE = "Gmail is limited to one email step and the authorized test inbox.";
export function gmailPilotSequenceIssue(steps:readonly {type:string}[]):string|null{
  return steps.length===1&&steps[0].type==="email"?null:GMAIL_PILOT_CAMPAIGN_ISSUE;
}
export function gmailPilotRecipientIssue(address:string, emails:readonly (string|null|undefined)[]):string|null{
  const norm=(value:string|null|undefined)=>value?.trim().toLowerCase()||"";
  return emails.length===1&&norm(address)&&norm(emails[0])===norm(address)?null:GMAIL_PILOT_CAMPAIGN_ISSUE;
}
