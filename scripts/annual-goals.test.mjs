import test from "node:test";
import assert from "node:assert/strict";
import { ANNUAL_GOALS, parseAnnualGoals, annualGoalFollowUps } from "../lib/campaigns/annual-goals.ts";

test("exact six bilingual choices", () => {
  assert.equal(ANNUAL_GOALS.length, 6);
  assert.equal(new Set(ANNUAL_GOALS.map(g => g.id)).size, 6);
  assert.ok(ANNUAL_GOALS.every(g => g.en && g.es && g.task));
});
test("rejects empty, oversized, unrecognized and malformed payloads", () => {
  for (const invalid of [undefined, null, {}, [], "buy", ["buy", "other"], [1], Array(7).fill("buy")]) {
    assert.equal(parseAnnualGoals(invalid), null);
    assert.equal(annualGoalFollowUps(invalid), null);
  }
});
test("canonical order and dedupe", () => {
  assert.deepEqual(parseAnnualGoals(["market_updates", "buy", "buy"]), ["buy", "market_updates"]);
});
test("each choice produces distinct internal follow-up, never permission to send", () => {
  const ids = ANNUAL_GOALS.map(g => g.id);
  const result = annualGoalFollowUps(ids);
  assert.equal(result.length, 6);
  assert.equal(new Set(result.map(r => r.title)).size, 6);
  assert.ok(result.every(r => r.outboundAuthorized === false));
  assert.deepEqual(result.map(r => r.interest), ids);
});
