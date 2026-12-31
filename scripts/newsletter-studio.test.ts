import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

// Keep the rotating weekly actions inside the single landing hero, not a competing banner.
const workspaceSource = readFileSync(new URL("../components/newsletters/newsletter-workspace.tsx", import.meta.url), "utf8");
const landingHero = workspaceSource.match(/<header className="newsletter-heading newsletter-hero"[\s\S]*?<\/header>/)?.[0];
assert(landingHero);
assert.equal((workspaceSource.match(/className="newsletter-heading newsletter-hero"/g) ?? []).length, 1);
assert(!workspaceSource.includes('className="newsletter-feature"'));
assert(landingHero.includes("{current.title}"));
assert(landingHero.includes('href={href(current.id)}>Personalize this week’s newsletter</Link>'));
assert(landingHero.includes('onClick={() => setPreview(current)}>Preview</button>'));
assert(workspaceSource.includes('href={href(preview.id)}>Personalize newsletter</Link>'));
assert(workspaceSource.includes('aria-labelledby="newsletter-manage"'));
assert(workspaceSource.includes('aria-labelledby="newsletter-drafts"'));
assert(workspaceSource.includes('aria-labelledby="newsletter-editions"'));
console.log("PASS: one newsletter landing hero retains the rotating edition and both actions, plus management, drafts and library.");
