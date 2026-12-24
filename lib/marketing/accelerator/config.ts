import "server-only";
import { INTERNAL_IDS } from "@/lib/billing/internal/policy";

export function acceleratorConfig(allowInactive = false) {
  if (!allowInactive && process.env.MYARI_ACCELERATOR_ENABLED !== "true") return null;
  const production = process.env.VERCEL_ENV === "production";
  if (!production && process.env.VERCEL_ENV !== "preview") return null;
  const owner = process.env.MYARI_ACCELERATOR_OWNER_ID?.trim() ?? "";
  const origin = process.env.MYARI_ACCELERATOR_ORIGIN?.trim() ?? "";
  const secret = process.env.MYARI_ACCELERATOR_TOKEN_SECRET?.trim() ?? "";
  const webhookSecret = process.env.MYARI_ACCELERATOR_WEBHOOK_SECRET?.trim() ?? "";
  const apiKey = process.env.RESEND_API_KEY?.trim() ?? "";
  const from = process.env.RESEND_FROM_EMAIL?.trim() ?? "";
  const allowed = (process.env.MYARI_ACCELERATOR_QA_EMAILS ?? "")
    .split(",").map(email => email.trim().toLowerCase()).filter(Boolean);
  try {
    const db = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    const url = new URL(origin);
    const expected = production ? "qlochlyyimulyzzrzyac.supabase.co" : "jzgbalyusrhkrolrrssx.supabase.co";
    if (db.protocol !== "https:" || db.hostname !== expected || db.username || db.password ||
      url.protocol !== "https:" || url.origin !== origin || url.username || url.password) return null;
    if (production && (owner !== INTERNAL_IDS[1] || origin !== "https://www.myari.io")) return null;
    if (!production && (INTERNAL_IDS.some(id => id === owner) || !url.hostname.endsWith(".vercel.app") ||
      (!allowInactive && (!allowed.length || allowed.length > 5)))) return null;
    if (!owner || !/^user_[A-Za-z0-9]+$/.test(owner)) return null;
    if (!allowInactive && (secret.length < 32 ||
      !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(webhookSecret) ||
      Buffer.from(webhookSecret.slice(6), "base64").length < 16 ||
      !apiKey || !/^(?:hello@myari\.io|[^<>\r\n]+<hello@myari\.io>)$/i.test(from))) return null;
    return { production, owner, origin, secret, webhookSecret, apiKey, from, allowed };
  } catch { return null; }
}
