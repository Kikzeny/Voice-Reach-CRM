import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { sealAnnualGoalBinding, openAnnualGoalBinding } from "../lib/campaigns/annual-goals-token.ts";
const binding = { ownerId: "synthetic-workspace-a", campaignId: randomUUID(), recipientId: randomUUID(), contactId: randomUUID() };
const key = randomBytes(32);
const now = 100000;
test("opaque authenticated binding round trips with fresh nonce", () => {
  const one = sealAnnualGoalBinding(binding, key, 5000, now);
  const two = sealAnnualGoalBinding(binding, key, 5000, now);
  assert.notEqual(one, two);
  assert.ok(!Buffer.from(one.slice(3), "base64url").includes(Buffer.from(binding.ownerId)));
  assert.deepEqual(openAnnualGoalBinding(one, key, now), binding);
});
test("tampered ciphertext and wrong key rejected", () => {
  const token = sealAnnualGoalBinding(binding, key, 5000, now);
  const bytes = Buffer.from(token.slice(3), "base64url");
  bytes[bytes.length - 1] ^= 1;
  assert.equal(openAnnualGoalBinding("v1." + bytes.toString("base64url"), key, now), null);
  assert.equal(openAnnualGoalBinding(token, randomBytes(32), now), null);
  assert.equal(openAnnualGoalBinding(token, Buffer.alloc(0), now), null);
});
test("expiry, future issuance, malformed and oversized payload fail closed", () => {
  const token = sealAnnualGoalBinding(binding, key, 5000, now);
  for (const t of [now - 1, now + 5000, now + 5001]) assert.equal(openAnnualGoalBinding(token, key, t), null);
  for (const value of [null, "v2." + token.slice(3), "v1.!", "v1." + "a".repeat(2000), token + "="]) assert.equal(openAnnualGoalBinding(value, key, now), null);
});
test("reject unsafe key, duration and recipient binding", () => {
  assert.throws(() => sealAnnualGoalBinding(binding, Buffer.alloc(16), 5000, now));
  assert.throws(() => sealAnnualGoalBinding(binding, key, 0, now));
  assert.throws(() => sealAnnualGoalBinding(binding, key, 31 * 86400000, now));
  assert.throws(() => sealAnnualGoalBinding({...binding, recipientId: "not-a-uuid"}, key, 5000, now));
});
