import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { acceleratorConfig } from "./config";
import { ACCELERATOR_CAMPAIGN, ACCELERATOR_DISCLOSURE, ACCELERATOR_PATH, ACCELERATOR_PDF, ACCELERATOR_VERSION } from "./shared";

const tag = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const RequestBody = z.object({
  requestId: z.string().uuid(),
  name: z.string().trim().max(100).refine(v => !/[\r\n\x00-\x1f\x7f]/.test(v)).default(""),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  marketing: z.boolean(),
  version: z.literal(ACCELERATOR_VERSION),
  website: z.string().max(0).optional(),
  attribution: z.object({ source: tag.optional(), medium: tag.optional(), content: tag.optional() }).strict().default({}),
}).strict();
export const PreferenceBody = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  action: z.enum(["confirm", "unsubscribe"]),
}).strict();
type Body = z.infer<typeof RequestBody>;
type Config = NonNullable<ReturnType<typeof acceleratorConfig>>;
type Begin = { send: boolean; receiptId: string; alreadyAccepted: boolean; includeConfirmation: boolean; leadId: string };
export function sha(v: string) { return createHash("sha256").update(v).digest("hex"); }
export function token(secret: string, kind: string, value: string) {
  return createHmac("sha256", secret).update(kind + ":" + value).digest("hex");
}
export async function readLimited(req: Request, limit: number) {
  const reader = req.body?.getReader();
  if (!reader) throw Error("invalid");
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw Error("too_large"); }
    parts.push(value);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts));
}
export function sameOrigin(req: Request, config: Config) {
  return new URL(req.url).origin === config.origin && req.headers.get("origin") === config.origin &&
    req.headers.get("sec-fetch-site") !== "cross-site" &&
    /^application\/json(?:;|$)/i.test(req.headers.get("content-type") ?? "");
}
async function rpc(name: string, args: Record<string, unknown>) {
  const out = await db.rpc(name, args);
  if (out.error) {
    const message = out.error.message ?? "";
    if (message.includes("rate_limited")) throw Error("rate_limited");
    if (message.includes("request_conflict")) throw Error("request_conflict");
    throw Error("storage_unavailable");
  }
  return out.data;
}
async function verifyProductionOwner(config: Config) {
  if (!config.production) return;
  const result = await db.from("contact_allowance_overrides")
    .select("enabled,clerk_environment,identity_verified_at")
    .eq("owner_id", config.owner).maybeSingle();
  if (result.error || !result.data?.enabled || result.data.clerk_environment !== "live" ||
    !result.data.identity_verified_at) throw Error("storage_unavailable");
}
export async function requestKit(config: Config, body: Body) {
  if (!config.production && !config.allowed.includes(body.email)) throw Error("qa_recipient_blocked");
  await verifyProductionOwner(config);
  const confirm = token(config.secret, "confirm", config.owner + ":" + body.requestId + ":" + body.email);
  const unsub = token(config.secret, "unsubscribe", config.owner + ":" + body.email);
  const attribution = { campaign: ACCELERATOR_CAMPAIGN, ...body.attribution };
  const digest = sha(JSON.stringify([body.email, body.name, body.marketing, body.version, attribution]));
  const result = await rpc("accelerator_begin", {
    p_owner: config.owner, p_request: body.requestId, p_email: body.email, p_name: body.name,
    p_marketing: body.marketing, p_version: body.version, p_attribution: { ...attribution, disclosure: ACCELERATOR_DISCLOSURE },
    p_digest: digest, p_confirm_hash: sha(confirm), p_unsub_hash: sha(unsub),
  }) as Begin;
  if (!result || result.receiptId !== body.requestId || typeof result.send !== "boolean") throw Error("storage_unavailable");
  if (result.alreadyAccepted) return { delivery: "accepted", confirmationRequested: Boolean(result.includeConfirmation) };
  if (!result.send) return { delivery: "not_sent", confirmationRequested: false };
  const greeting = body.name ? "Hi " + body.name + "," : "Hello,";
  const link = config.origin + ACCELERATOR_PDF;
  const confirmation = config.origin + ACCELERATOR_PATH + "/preferences#confirm=" + confirm;
  const unsubscribe = config.origin + ACCELERATOR_PATH + "/preferences#unsubscribe=" + unsub;
  const text = [
    greeting, "", "Thank you for requesting your complimentary 2027 Realtor Business Accelerator Kit.",
    "Download your kit: " + link, "", "No purchase or subscription is required.",
    ...(result.includeConfirmation ? ["", "You also selected optional MyARI marketing email. Confirm that choice here (valid for 48 hours): " + confirmation,
      "If you do not confirm, no marketing subscription is created. To opt out: " + unsubscribe] : []),
    "", "Warmly,", "Kikzeny Cartagena | Realtor® and Founder, MyARI", "hello@myari.io",
    "MyARI, 241 Nob Hill Circle, Longwood, FL 32779",
  ].join("\n");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json",
      "Idempotency-Key": "accelerator-" + body.requestId }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ from: config.from, to: [body.email], reply_to: "hello@myari.io",
      subject: "Your complimentary 2027 Realtor Business Accelerator Kit", text }),
  });
  const receipt = await response.json().catch(() => null);
  if (!response.ok || typeof receipt?.id !== "string" || !receipt.id || receipt.id.length > 128) throw Error("provider_unavailable");
  const saved = await rpc("accelerator_record", { p_owner: config.owner, p_request: body.requestId, p_provider: receipt.id });
  if (!saved?.ok || saved.receiptId !== body.requestId) throw Error("storage_unavailable");
  return { delivery: "accepted", confirmationRequested: Boolean(result.includeConfirmation) };
}
export async function preference(config: Config, value: z.infer<typeof PreferenceBody>) {
  return rpc("accelerator_preference", { p_owner: config.owner, p_hash: sha(value.token), p_action: value.action });
}
export function validWebhook(raw: string, headers: Headers, secret: string, now = Date.now()) {
  const event = headers.get("svix-id") ?? "", timestamp = headers.get("svix-timestamp") ?? "";
  const signatures = headers.get("svix-signature") ?? "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(event) || !/^\d{1,12}$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300 || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret)) return false;
  const key = Buffer.from(secret.slice(6), "base64");
  if (key.length < 16) return false;
  const expected = createHmac("sha256", key).update(event + "." + timestamp + "." + raw).digest();
  return signatures.split(" ").some(s => {
    const [version, signature] = s.split(",");
    if (version !== "v1" || !signature || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) return false;
    const b = Buffer.from(signature, "base64");
    return b.length === expected.length && timingSafeEqual(b, expected);
  });
}
export async function correlateProviderEvent(headers: Headers, raw: string, config: Config) {
  if (!validWebhook(raw, headers, config.webhookSecret)) throw Error("bad_signature");
  const event = z.object({
    type: z.string(), data: z.object({ email_id: z.string().min(1).max(128) }).passthrough(),
  }).passthrough().parse(JSON.parse(raw));
  if (!["email.delivered", "email.bounced", "email.complained", "email.failed"].includes(event.type))
    return { ignored: true };
  return rpc("accelerator_provider_event", {
    p_owner: config.owner, p_event: headers.get("svix-id"), p_provider: event.data.email_id, p_type: event.type,
  });
}
