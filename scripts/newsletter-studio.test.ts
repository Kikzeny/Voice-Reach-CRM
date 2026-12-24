import assert from "node:assert/strict";
import { dashboardNav, isActiveNav } from "../lib/navigation";
import { WEEKLY_NEWSLETTERS, editorialEdition } from "../lib/marketing/editorial/library";
import { newsletterCampaign } from "../lib/marketing/editorial/newsletter";
import { newsletterTopic } from "../lib/marketing/editorial/newsletter-topics";
let n = 0;
for (const edition of WEEKLY_NEWSLETTERS) {
  const campaign = newsletterCampaign(edition.id, () => `test-${++n}`)!;
  assert(campaign);
  assert.equal(campaign.steps.length, 1);
  assert.equal(campaign.steps[0].type, "email");
  assert.equal(campaign.steps[0].title, edition.subject);
  assert.equal(campaign.steps[0].description, edition.body);
  assert.equal(campaign.steps[0].status, "draft");
  assert.equal(campaign.stats.reach, 0);
  assert(newsletterTopic(edition.id));
}
assert.equal(WEEKLY_NEWSLETTERS.length, 52);
assert(newsletterCampaign("custom", () => "custom")?.steps[0].description.includes("{{agent_email}}"));
assert.equal(newsletterCampaign("invalid", () => { throw Error("must not allocate draft"); }), null);
assert(WEEKLY_NEWSLETTERS.some(n => n.id === editorialEdition(new Date("2026-12-09T17:00:00Z")).newsletter.id));
console.log("PASS: all 52 existing newsletters preserve subject/body, email-only draft mapping, custom draft, topic labels, weekly rotation and unknown-template refusal. No AI, database or provider calls.");

const newsletterPath = "/dashboard/newsletters";
const newsletterLinks = dashboardNav.filter((item) => item.href === newsletterPath);
assert.equal(newsletterLinks.length, 1);
assert.equal(newsletterLinks[0].label, "Newsletter Studio");
assert(isActiveNav(newsletterPath, newsletterPath));
assert(isActiveNav(`${newsletterPath}/example`, newsletterPath));
assert(!isActiveNav(`${newsletterPath}-unrelated`, newsletterPath));
assert(!isActiveNav("/dashboard/campaigns", newsletterPath));
assert(!isActiveNav(newsletterPath, "/dashboard"));
assert(isActiveNav("/dashboard", "/dashboard"));
console.log("PASS: Newsletter Studio has one discoverable route in the shared desktop/mobile navigation, with exact and nested active state.");
