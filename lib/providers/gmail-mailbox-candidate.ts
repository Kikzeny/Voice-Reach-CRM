// Review-only transport foundation. Not registered or enabled by this module.
// The existing dispatch authorization / evidence path must supply an owner-bound,
// securely decrypted mailbox and freshly authorized, rendered single-recipient request.
import { randomBytes } from "node:crypto";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const email = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const headerSafe = (s: string) => Array.from(s).every((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127);
const b64Lines = (s: string) => Buffer.from(s, "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
const validAddress = (s: string) => s.length <= 254 && email.test(s);
type VerifiedMailbox = {
  ownerId: string;
  address: string;
  verified: boolean;
  scopes: readonly string[];
  accessToken: string;
};
type RenderedEmail = {
  ownerId: string;
  to: string;
  subject: string;
  text: string;
  html: string;
};
type Delivery = {
  ok: boolean;
  status: "sent" | "blocked" | "failed";
  providerMessageId?: string;
  uncertain?: boolean;
  error?: string;
  rawResponse?: {code:number};
};

// No request From override, no CC/BCC, no recipient-supplied header values.
export function gmailRawEmail(mailbox: VerifiedMailbox, message: RenderedEmail): string | null {
  if (!mailbox.verified || !mailbox.ownerId || mailbox.ownerId !== message.ownerId ||
      !mailbox.scopes.includes(GMAIL_SEND_SCOPE) ||
      !validAddress(mailbox.address) || !validAddress(message.to) ||
      !message.subject.trim() || !headerSafe(message.subject) ||
      Buffer.byteLength(message.subject, "utf8") > 180 ||
      !message.text.trim() || !message.html.trim() ||
      Buffer.byteLength(message.text + message.html, "utf8") > 256*1024) return null;
  const boundary = "myari_" + randomBytes(18).toString("hex");
  // Encoded-word chunks must be <= 75 chars; split UTF-8 on Unicode code points.
  const words: string[] = [];
  let part = "";
  for (const char of message.subject) {
    if (Buffer.byteLength(part + char, "utf8") > 42) {
      words.push("=?UTF-8?B?" + Buffer.from(part).toString("base64") + "?=");
      part = "";
    }
    part += char;
  }
  if (part) words.push("=?UTF-8?B?" + Buffer.from(part).toString("base64") + "?=");
  const mime = [
    "From: " + mailbox.address, "To: " + message.to,
    "Reply-To: " + mailbox.address, "Subject: " + words.join("\r\n "),
    "MIME-Version: 1.0", 'Content-Type: multipart/alternative; boundary="' + boundary + '"', "",
    "--" + boundary, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    b64Lines(message.text), "--" + boundary,
    "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    b64Lines(message.html), "--" + boundary + "--", "",
  ].join("\r\n");
  return Buffer.from(mime, "utf8").toString("base64url");
}

// Caller must reserve usage and evidence and authorize immediately before this call.
// This is deliberately not an OAuth implementation, retry queue, or consent authority.
export async function sendGmailMailboxCandidate(
  mailbox: VerifiedMailbox,
  message: RenderedEmail,
  authorize: () => Promise<boolean>,
  request: typeof fetch,
): Promise<Delivery> {
  const raw = gmailRawEmail(mailbox, message);
  if (!raw || !mailbox.accessToken.trim() || !headerSafe(mailbox.accessToken))
    return {ok:false,status:"blocked",error:"Connect and verify your sending email."};
  try {
    if (!(await authorize())) return {ok:false,status:"blocked",error:"This recipient is not cleared to receive the message."};
  } catch {
    return {ok:false,status:"blocked",error:"Sending eligibility could not be verified."};
  }
  try {
    const response = await request(SEND_URL, {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(15000),
      headers:{Authorization:"Bearer " + mailbox.accessToken, "Content-Type":"application/json"},
      body:JSON.stringify({raw}),
    });
    if (response.status === 401 || response.status === 403)
      return {ok:false,status:"blocked",rawResponse:{code:response.status},error:"Reconnect your email or review provider authorization."};
    if (response.status === 429)
      return {ok:false,status:"blocked",rawResponse:{code:429},error:"Your email provider has paused sending. Wait for capacity before continuing."};
    if (!response.ok)
      return {ok:false,status:"failed",rawResponse:{code:response.status},uncertain:![400,404,413,422].includes(response.status),error:"Email provider did not confirm submission."};
    const result = await response.json().catch(() => null);
    if (!result || typeof result.id !== "string" || !result.id.trim())
      return {ok:false,status:"failed",uncertain:true,error:"Email submission is uncertain; reconcile before retrying."};
    return {ok:true,status:"sent",providerMessageId:result.id};
  } catch {
    return {ok:false,status:"failed",uncertain:true,error:"Email submission is uncertain; reconcile before retrying."};
  }
}
