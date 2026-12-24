import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
import { acceleratorConfig } from "./config";
import { ACCELERATOR_CAMPAIGN, ACCELERATOR_DISCLOSURE, ACCELERATOR_ORIGIN, ACCELERATOR_PATH, ACCELERATOR_PDF, ACCELERATOR_VERSION } from "./shared";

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
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char] ?? char));

/** Transactional kit email. The server supplies the confirmation token only for
 * a pending affirmative request. Browser input is escaped; no tracking parameters
 * or preference tokens are attached to image URLs. */
export function acceleratorEmail(input: { name: string; origin: string; confirmation: string | null; unsubscribe: string }) {
  const greeting = input.name ? "Hi " + input.name + "," : "Hello,";
  const link = input.origin + ACCELERATOR_PDF;
  const confirmation = input.confirmation ? input.origin + ACCELERATOR_PATH + "/preferences#confirm=" + input.confirmation : null;
  const unsubscribe = input.origin + ACCELERATOR_PATH + "/preferences#unsubscribe=" + input.unsubscribe;
  const privacy = input.origin + "/privacy";
  const items = [
    "A 30-day business growth action plan", "Seven powerful real estate AI prompts", "Six relationship-first follow-up templates",
    "A weekly content planning strategy", "A printable productivity scorecard",
  ];
  const text = [
    "YOUR BEST YEAR STARTS HERE.", "", greeting, "",
    "A more organized, intentional and productive real estate business starts with the right systems.",
    "", "As a fellow Realtor and founder of MyARI, I created this complimentary Business Accelerator Kit to help you enter 2027 with clarity, confidence and a practical action plan.",
    "", "Inside, you'll discover:", ...items.map(item => "- " + item), "", "Download My Complimentary Kit: " + link,
    "", "No purchase or subscription is required.",
    ...(confirmation ? ["", "LET'S KEEP GROWING TOGETHER.", "You requested access to MyARI's exclusive Realtor resources, AI strategies, product updates and special offers. Confirm your preference below to stay connected.",
      "Confirm My Email Subscription: " + confirmation, "Confirmation is valid for 48 hours. Marketing is optional; no marketing subscription is created without confirmation.",
      "Unsubscribe or manage your email preference: " + unsubscribe] : []),
    "", "Warmly,", "Kikzeny Cartagena", "REALTOR® & Founder, MyARI", "hello@myari.io", "https://www.myari.io",
    "", "MyARI, 241 Nob Hill Circle, Longwood, FL 32779", "Privacy policy: " + privacy,
  ].join("\n");
  const button = (href: string, label: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 12px;width:100%"><tr><td bgcolor="#153e32" style="background:#153e32;border-radius:6px;text-align:center;mso-padding-alt:16px 20px;"><a href="${escapeHtml(href)}" class="cta" style="display:block;border:1px solid #b99a55;border-radius:6px;padding:16px 20px;font:bold 16px Arial,sans-serif;color:#ffffff!important;text-decoration:none;line-height:1.4;mso-padding-alt:0;">${label}</a></td></tr></table>`;
  // Existing publicly accessible, approved brand files work even for protected QA;
  // preference and PDF destinations always use the exact validated environment.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Your complimentary Realtor Business Accelerator Kit</title><style>
  @media only screen and (max-width:600px){.pad{padding:24px 20px!important}.title{font-size:34px!important;line-height:1.15!important}}
  @media (prefers-color-scheme:dark){.outer{background:#152b24!important}.paper{background:#f7f1e6!important;color:#17372e!important}.muted{color:#40594f!important}.cta{background:#153e32!important;color:#ffffff!important}.opt{background:#e9e1ce!important;color:#17372e!important}.footer{background:#142f26!important;color:#fbf4e8!important}}
  </style></head><body class="outer" style="margin:0;padding:0;background:#eae5d9;font-family:Arial,Helvetica,sans-serif;color:#17372e;-webkit-text-size-adjust:100%;"><div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">A complimentary plan, AI prompts and follow-up templates for a stronger 2027.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#eae5d9" class="outer" style="background:#eae5d9;"><tr><td align="center" style="padding:20px 10px;">
  <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="paper" bgcolor="#f7f1e6" style="max-width:600px;background:#f7f1e6;border:1px solid #c6b17a;border-radius:10px;overflow:hidden;">
  <tr><td align="center" bgcolor="#153e32" style="padding:24px 22px;background:#153e32;border-bottom:2px solid #c8ad70;"><a href="${ACCELERATOR_ORIGIN}" style="text-decoration:none;color:#fff;"><img src="${ACCELERATOR_ORIGIN}/brand/myari-logo.png" width="72" alt="MyARI" style="width:72px;max-width:100%;height:auto;display:block;background:#f7f1e6;border-radius:8px;margin:0 auto 9px;border:0;"><span style="font:600 24px Georgia,serif;color:#fff;letter-spacing:1px;">MyARI</span></a></td></tr>
  <tr><td class="pad paper" bgcolor="#f7f1e6" style="padding:34px 36px 12px;background:#f7f1e6;color:#17372e;"><p style="margin:0 0 12px;font:bold 12px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#6c5627;">Complimentary 2027 planning edition</p><h1 class="title" style="margin:0 0 16px;font:normal 44px/1.05 Georgia,serif;color:#153e32;">Your Best Year<br>Starts Here.</h1><p style="margin:0;font:16px/1.7 Arial,sans-serif;color:#40594f;" class="muted">A practical plan for a more organized, intentional real estate business.</p></td></tr>
  <tr><td style="padding:12px 0;"><img src="${ACCELERATOR_ORIGIN}${ACCELERATOR_PATH}/hero.webp" width="598" alt="Emerald planner, open notebook and small gold house on a warm stone desk" style="width:100%;max-width:598px;height:auto;display:block;border:0;"></td></tr>
  <tr><td class="pad paper" bgcolor="#f7f1e6" style="padding:20px 36px 34px;background:#f7f1e6;color:#17372e;font:16px/1.65 Arial,sans-serif;"><p style="margin:0 0 16px;">${escapeHtml(greeting)}</p><p style="margin:0 0 16px;">A more organized, intentional and productive real estate business starts with the right systems.</p><p style="margin:0 0 20px;">As a fellow Realtor and founder of MyARI, I created this complimentary Business Accelerator Kit to help you enter 2027 with clarity, confidence and a practical action plan.</p><p style="margin:0 0 8px;font:bold 18px Georgia,serif;color:#153e32;">Inside, you’ll discover:</p><ul style="margin:0;padding-left:22px;line-height:1.65;">${items.map(item => `<li style="margin:6px 0;">${escapeHtml(item)}</li>`).join("")}</ul>
  ${button(link,"Download My Complimentary Kit")}<p class="muted" style="font-size:13px;color:#40594f;margin:8px 0 0;">No purchase, credit card or subscription required.</p>
  ${confirmation ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:30px 0 24px;"><tr><td bgcolor="#e9e1ce" class="opt" style="padding:22px;background:#e9e1ce;color:#17372e;border:1px solid #c8ad70;border-radius:8px;"><h2 style="font:normal 27px/1.2 Georgia,serif;margin:0 0 12px;color:#153e32;">Let’s Keep Growing Together.</h2><p style="margin:0;">You requested access to MyARI’s exclusive Realtor resources, AI strategies, product updates and special offers. Confirm your preference below to stay connected.</p>${button(confirmation,"Confirm My Email Subscription")}<p style="font-size:13px;margin:10px 0 0;">Confirmation is valid for 48 hours. Marketing is optional; no marketing subscription is created without confirmation.</p><p style="font-size:13px;margin:10px 0 0;"><a href="${escapeHtml(unsubscribe)}" style="color:#153e32;text-decoration:underline;">Unsubscribe or manage your email preference</a>.</p></td></tr></table>` : ""}
  <p style="margin:28px 0 4px;">Warmly,</p><p style="font:normal 24px Georgia,serif;color:#153e32;margin:4px 0 6px;">Kikzeny Cartagena</p><p style="font-size:14px;line-height:1.5;margin:0;">REALTOR® &amp; Founder, MyARI<br><a href="mailto:hello@myari.io" style="color:#153e32;text-decoration:underline;">hello@myari.io</a> · <a href="${ACCELERATOR_ORIGIN}" style="color:#153e32;text-decoration:underline;">www.myari.io</a></p></td></tr>
  <tr><td align="center" bgcolor="#142f26" class="footer" style="padding:20px 22px;background:#142f26;color:#fbf4e8;font:12px/1.6 Arial,sans-serif;"><strong>MyARI</strong><br>241 Nob Hill Circle<br>Longwood, FL 32779<br><a href="${escapeHtml(privacy)}" style="color:#f9df9c;text-decoration:underline;">Privacy policy</a>${confirmation ? ` · <a href="${escapeHtml(unsubscribe)}" style="color:#f9df9c;text-decoration:underline;">Email preferences</a>` : ""}</td></tr></table>
  <!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return { text, html };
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
  const { text, html } = acceleratorEmail({
    name: body.name, origin: config.origin, confirmation: result.includeConfirmation ? confirm : null, unsubscribe: unsub,
  });
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json",
      "Idempotency-Key": "accelerator-" + body.requestId }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ from: config.from, to: [body.email], reply_to: "hello@myari.io",
      subject: "Your complimentary 2027 Realtor Business Accelerator Kit", text, html }),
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
