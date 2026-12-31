// Deliberately limited to the authorized controlled owner-inbox test. Never auto-select Gmail or fall back to another sender.
type PilotRequest={ownerId?:string;channel:string;to:string;contactId?:string;idempotencyKey?:string;approvedMessage?:unknown;emailAttachments?:readonly unknown[]};
export function gmailPilotRequestIssue(r:PilotRequest,config:{owner:string;address:string}|null,enabled:boolean){
 if(!enabled||!config||r.ownerId!==config.owner||r.channel!=='email'||r.to.trim().toLowerCase()!==config.address.trim().toLowerCase()||!r.contactId||!r.idempotencyKey)return 'Gmail is limited to the authorized pilot test inbox.';
 if(r.approvedMessage)return 'This sender needs a new provider-bound approval flow.';
 if(r.emailAttachments?.length)return 'Gmail attachments are not available in this pilot.';
 return null;
}
const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
export function renderGmailText(text:string){return text.split('\n').map(line=>{const parts=line.split(/(https:\/\/[^\s<>"']+)/g);return `<p>${parts.map((part,i)=>i%2?`<a href="${escape(part)}">${escape(part)}</a>`:escape(part)).join('')}</p>`;}).join('');}

// Only adapter-authored messages are allowed across the provider boundary.
// An uncertain submission takes precedence: never invite a blind retry.
export function gmailPilotPublicFailure(result:{uncertain?:boolean;error?:string}):string{
 if(result.uncertain)return 'Submission may have occurred. Reconcile provider records before any retry.';
 const safe=[
  'Connect and verify your sending email.',
  'This recipient is not cleared to receive the message.',
  'Sending eligibility could not be verified.',
  'Reconnect your email or review provider authorization.',
  'Your email provider has paused sending. Wait for capacity before continuing.',
  'Gmail is limited to the authorized pilot test inbox.',
  'This sender needs a new provider-bound approval flow.',
  'Gmail attachments are not available in this pilot.',
  'Delivery evidence is unavailable. No message was submitted.',
  'Gmail could not be verified. Reconnect or review sending eligibility.',
 ];
 return safe.includes(result.error??'')?result.error!:'The provider could not confirm this submission. Review delivery evidence before retrying.';
}
