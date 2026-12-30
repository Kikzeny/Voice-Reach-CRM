import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const AAD = Buffer.from("myari:annual-goals:v1", "utf8");
const MAX_TTL = 30 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const B64 = /^[A-Za-z0-9_-]+$/;
export type AnnualGoalBinding = {
  ownerId: string;
  campaignId: string;
  recipientId: string;
  contactId: string;
};
type Claims = AnnualGoalBinding & { issuedAt: number; expiresAt: number };
function validBinding(value: unknown): value is AnnualGoalBinding {
  if (!value || typeof value !== "object") return false;
  const b = value as AnnualGoalBinding;
  return typeof b.ownerId === "string" && b.ownerId.length > 0 && b.ownerId.length <= 128 &&
    [b.campaignId, b.recipientId, b.contactId].every(id => typeof id === "string" && UUID.test(id));
}
function validKey(key: Buffer) { return Buffer.isBuffer(key) && key.length === 32; }

/**
 * Server-only token codec. The caller supplies a dedicated, securely managed
 * 32-byte encryption key. No fallback, embedded secret or public identifiers.
 * Encryption/authentication do NOT prove current recipient eligibility: the
 * database must recheck owner, campaign, recipient, contact, suppression,
 * actual live dispatch and atomically deduplicate before recording anything.
 */
export function sealAnnualGoalBinding(binding: AnnualGoalBinding, key: Buffer, ttlMs: number, now = Date.now()): string {
  if (!validKey(key) || !validBinding(binding) || !Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > MAX_TTL || !Number.isSafeInteger(now + ttlMs)) throw new Error("Invalid annual goal binding");
  const claims: Claims = { ownerId: binding.ownerId, campaignId: binding.campaignId, recipientId: binding.recipientId, contactId: binding.contactId, issuedAt: now, expiresAt: now + ttlMs };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(claims), "utf8"), cipher.final()]);
  return "v1." + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

export function openAnnualGoalBinding(token: unknown, key: Buffer, now = Date.now()): AnnualGoalBinding | null {
  if (!validKey(key) || typeof token !== "string" || token.length > 1024 || !Number.isSafeInteger(now) || now < 0 || !token.startsWith("v1.")) return null;
  const encoded = token.slice(3);
  if (!B64.test(encoded)) return null;
  try {
    const packed = Buffer.from(encoded, "base64url");
    if (packed.toString("base64url") !== encoded || packed.length <= 28) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, packed.subarray(0, 12));
    decipher.setAAD(AAD);
    decipher.setAuthTag(packed.subarray(12, 28));
    const raw: unknown = JSON.parse(Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString("utf8"));
    if (!validBinding(raw)) return null;
    const claims = raw as Claims;
    if (!Number.isSafeInteger(claims.issuedAt) || !Number.isSafeInteger(claims.expiresAt) ||
        claims.issuedAt < 0 || claims.issuedAt > now || claims.expiresAt <= now || claims.expiresAt <= claims.issuedAt ||
        claims.expiresAt - claims.issuedAt > MAX_TTL) return null;
    return { ownerId: claims.ownerId, campaignId: claims.campaignId, recipientId: claims.recipientId, contactId: claims.contactId };
  } catch { return null; }
}
