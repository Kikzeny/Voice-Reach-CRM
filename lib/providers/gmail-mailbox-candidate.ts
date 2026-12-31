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
type InlineImage = {
  contentId: string;
  mimeType: "image/png" | "image/jpeg" | "image/gif" | "image/webp";
  contentBase64: string;
};
type RenderedEmail = {
  ownerId: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  // Server-owned, reviewed template assets only; never recipient-supplied or fetched here.
  inlineImages?: readonly InlineImage[];
};
type Delivery = {
  ok: boolean;
  status: "sent" | "blocked" | "failed";
  providerMessageId?: string;
  uncertain?: boolean;
  error?: string;
  rawResponse?: {code:number};
};

const MAX_INLINE_BYTES = 2 * 1024 * 1024;
const MAX_INLINE_TOTAL = 5 * 1024 * 1024;
const contentIdSafe = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$/;
function inlineImageParts(message: RenderedEmail) {
  const images = message.inlineImages ?? [];
  if (!Array.isArray(images) || images.length > 6) return null;
  const references = Array.from(message.html.matchAll(/cid:([^\s"'<>]+)/gi), m => m[1]);
  if (references.some(id => !contentIdSafe.test(id))) return null;
  const declared = new Set<string>();
  const parts: string[][] = [];
  let byteTotal = 0;
  for (const image of images) {
    if (!image || typeof image.contentId !== "string" || !contentIdSafe.test(image.contentId) ||
        declared.has(image.contentId) || typeof image.contentBase64 !== "string" ||
        image.contentBase64.length > Math.ceil(MAX_INLINE_BYTES / 3) * 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(image.contentBase64)) return null;
    const data = Buffer.from(image.contentBase64, "base64");
    if (data.toString("base64") !== image.contentBase64 || !data.length || data.length > MAX_INLINE_BYTES) return null;
    const hex = data.subarray(0, 12).toString("hex");
    const accepted = image.mimeType === "image/png" ? hex.startsWith("89504e470d0a1a0a")
      : image.mimeType === "image/jpeg" ? hex.startsWith("ffd8ff")
      : image.mimeType === "image/gif" ? hex.startsWith("474946383761") || hex.startsWith("474946383961")
      : image.mimeType === "image/webp" ? hex.startsWith("52494646") && hex.slice(16,24) === "57454250"
      : false;
    if (!accepted || !references.includes(image.contentId)) return null;
    byteTotal += data.length;
    if (byteTotal > MAX_INLINE_TOTAL) return null;
    declared.add(image.contentId);
    parts.push([
      "Content-Type: " + image.mimeType,
      "Content-Transfer-Encoding: base64",
      "Content-Disposition: inline",
      "Content-ID: <" + image.contentId + ">",
      "",
      image.contentBase64.match(/.{1,76}/g)!.join("\r\n"),
    ]);
  }
  if (references.some(id => !declared.has(id))) return null;
  return parts;
}

// No request From override, no CC/BCC, no recipient-supplied header values.
export function gmailRawEmail(mailbox: VerifiedMailbox, message: RenderedEmail): string | null {
  if (!mailbox.verified || !mailbox.ownerId || mailbox.ownerId !== message.ownerId ||
      !mailbox.scopes.includes(GMAIL_SEND_SCOPE) ||
      !validAddress(mailbox.address) || !validAddress(message.to) ||
      !message.subject.trim() || !headerSafe(message.subject) ||
      Buffer.byteLength(message.subject, "utf8") > 180 ||
      !message.text.trim() || !message.html.trim() ||
      Buffer.byteLength(message.text + message.html, "utf8") > 256*1024) return null;
  const images = inlineImageParts(message);
  if (!images) return null;
  const boundary = "myari_" + randomBytes(18).toString("hex");
  const related = "myari_" + randomBytes(18).toString("hex");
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
  const htmlPart = [
    "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    b64Lines(message.html),
  ];
  const richPart = images.length ? [
    'Content-Type: multipart/related; type="text/html"; boundary="' + related + '"', "",
    "--" + related, ...htmlPart,
    ...images.flatMap(part => ["--" + related, ...part]),
    "--" + related + "--",
  ] : htmlPart;
  const mime = [
    "From: " + mailbox.address, "To: " + message.to,
    "Reply-To: " + mailbox.address, "Subject: " + words.join("\r\n "),
    "MIME-Version: 1.0", 'Content-Type: multipart/alternative; boundary="' + boundary + '"', "",
    "--" + boundary, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
    b64Lines(message.text), "--" + boundary, ...richPart, "--" + boundary + "--", "",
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
