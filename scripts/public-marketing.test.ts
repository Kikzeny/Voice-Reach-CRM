import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FEATURE_PAGES, FEATURE_DISPLAY_ORDER } from "../lib/seo/feature-pages";
import {
  PUBLIC_NAV_GROUPS,
  MARKETING_FOOTER_PRODUCT,
  MARKETING_FOOTER_FEATURES,
  MARKETING_FOOTER_RESOURCES,
  MARKETING_FOOTER_COMPANY,
  MARKETING_FOOTER_LEGAL,
} from "../lib/seo/marketing-nav";
import { INDEXABLE_PATHS } from "../lib/seo/indexable-paths";
import { SITE_OFFER, primaryTrialCta } from "../lib/marketing/site-offer";
import { RESOURCE_ARTICLES } from "../lib/seo/resource-articles";
import { SEO_LANDING_PAGES } from "../lib/seo/landing-pages";
import { HERO_IMAGES } from "../lib/marketing/hero-images";
import { guideSearchTerms, matchesGuide } from "../lib/seo/resource-search";

const spanish = RESOURCE_ARTICLES["seguimiento-inmobiliario-bilingue"];
assert(matchesGuide(guideSearchTerms("¿Como organizar el seguimiento inmobiliario en un CRM?"), spanish.title, ""));
assert(matchesGuide(guideSearchTerms("buyer follow-up"), "CRM demo", "buyer follow up"));
assert(matchesGuide(guideSearchTerms("espanol"), "Español", ""));
assert(!matchesGuide(guideSearchTerms("???"), spanish.title, ""));
assert(!matchesGuide(guideSearchTerms("buyer unrelated"), "Buyer", ""));

const known = new Set<string>([...INDEXABLE_PATHS, "/sign-in", "/sign-up"]);
const links: { href: string; label: string }[] = [
  ...PUBLIC_NAV_GROUPS.flatMap<{ href: string; label: string }>((g) => g.links),
  ...MARKETING_FOOTER_PRODUCT,
  ...MARKETING_FOOTER_FEATURES,
  ...MARKETING_FOOTER_RESOURCES,
  ...MARKETING_FOOTER_COMPANY,
  ...MARKETING_FOOTER_LEGAL,
];
for (const link of links)
  assert.ok(known.has(link.href), `Unresolved navigation: ${link.href}`);
for (const p of [
  ...Object.values(FEATURE_PAGES),
  ...Object.values(RESOURCE_ARTICLES),
  ...Object.values(SEO_LANDING_PAGES),
]) {
  assert.ok(p.title && p.description, `Missing SEO metadata: ${p.path}`);
  assert.ok(known.has(p.path), `Missing sitemap route: ${p.path}`);
}
assert.equal(new Set(FEATURE_DISPLAY_ORDER).size, 20);
assert.equal(SITE_OFFER.cardRequired, false);
assert.equal(primaryTrialCta(), `Start My ${SITE_OFFER.trialDays}-Day Trial`);
for (const img of Object.values(HERO_IMAGES))
  assert.ok(existsSync("public" + img.src));
for (const href of INDEXABLE_PATHS) {
  const file = href === "/" ? "app/page.tsx" : `app${href}/page.tsx`;
  assert.ok(
    existsSync(file) ||
      href.startsWith("/features/") ||
      href.startsWith("/resources/") ||
      href.startsWith("/b/"),
    `Missing route: ${href}`,
  );
  if (href.startsWith("/b/")) {
    assert.ok(existsSync("app/b/[slug]/page.tsx"), "Missing subscriber brand route");
  }
}
console.log(
  `Public marketing: ${links.length} navigation/footer destinations and ${INDEXABLE_PATHS.length} indexable routes valid; metadata, image files, feature coverage and unchanged trial source verified.`,
);

// Public screenshots remain separate from architectural hero imagery.
const homepage = readFileSync(
  "components/marketing/public-product-experience.tsx",
  "utf8",
);
assert.ok(!homepage.includes('className="features-device"'));
assert.ok(
  homepage.indexOf('className="public-dashboard-editorial') >
    homepage.indexOf('id="capabilities"'),
);
for (const text of [
  "Your business. Beautifully connected.",
  "Your contacts, campaigns, conversations, and daily priorities—working together in one beautifully organized workspace.",
  "Keep every relationship organized.",
  "Automate thoughtful outreach.",
  "Stay focused on your next opportunity.",
])
  assert.ok(homepage.replace(/\s+/g, " ").includes(text));
assert.ok(existsSync("public/brand/product-captures/dashboard-editorial.webp"));
assert.ok(existsSync("public/brand/marketing/public-architectural-hero.webp"));

// Public polish preserves the offer, source-backed routes and gated conversion path.
const walkthrough = readFileSync(
  "components/marketing/public-walkthrough.tsx",
  "utf8",
);
const video = readFileSync("components/landing/demo-video.tsx", "utf8");
assert.ok(walkthrough.includes('aria-labelledby="walkthrough-title"'));
assert.ok(walkthrough.includes(".showModal()"));
assert.ok(walkthrough.includes("video.pause()"));
assert.ok(video.includes('preload="none"'));
assert.ok(!video.includes('<track kind="captions"'));
assert.ok(!video.includes("NEXT_PUBLIC_DEMO_VIDEO_URL</code>"));
for (const article of Object.values(RESOURCE_ARTICLES)) {
  for (const link of article.productLinks)
    assert.ok(known.has(link.href), `${article.slug}: ${link.href}`);
  for (const citation of article.citations ?? [])
    if (citation.href) assert.ok(citation.href.startsWith("https://"));
  assert.ok(!article.description.includes("Research-backed"));
}
assert.equal(
  FEATURE_PAGES["campaign-builder"].path,
  "/features/campaign-builder",
);
assert.ok(existsSync("public/brand/product-captures/builder.webp"));

import { referralProvider } from "../lib/marketing/referral";
import { articleSchema, productPageSchema, softwareApplicationSchema } from "../lib/seo/schema";
import { planById } from "../lib/billing/plans";
import sitemap from "../app/sitemap";
const urls = sitemap();
assert.equal(new Set(urls.map(item => item.url)).size, urls.length);
for (const article of Object.values(RESOURCE_ARTICLES)) {
  assert.ok(urls.some(item => item.url === "https://www.myari.io" + article.path && item.lastModified === (article.updatedAt ?? article.publishedAt)));
  for (const {href} of article.productLinks) assert.ok(known.has(href), href);
  assert.equal(articleSchema(article).author["@type"], "Organization");
}
assert.equal(softwareApplicationSchema().offers.price, planById("starter")?.price);
assert.equal(referralProvider("https://www.google.com/search?q=private"), "google.com");
assert.equal(referralProvider("https://chatgpt.com/c/example"), "chatgpt.com");
assert.equal(referralProvider("https://google.com.example.com"), undefined);
assert.equal(referralProvider("https://www.myari.io/"), undefined);
for (const page of Object.values(FEATURE_PAGES)) {
  const schema = productPageSchema({ name: page.title, description: page.description, url: page.path });
  assert.equal(schema.url, "https://www.myari.io" + page.path);
  assert.equal(schema.about["@id"], softwareApplicationSchema()["@id"]);
}

import { leadsRequired, scheduleDate, offers } from "../lib/seo/agent-tools";
import { closingsRequired } from "../lib/growth/model";
assert.equal(leadsRequired(10, 200), 500);
assert.equal(leadsRequired(1, 300), 34);
assert.equal(leadsRequired(10, 0), null);
assert.equal(leadsRequired(1, 10001), null);
assert.equal(scheduleDate("2028-02-28", 1), "Feb 29, 2028");
assert.equal(scheduleDate("2027-02-29", 1), "");
assert.equal(scheduleDate("2026-12-31", 1), "Jan 1, 2027");
assert.equal(offers[0].monthly, planById("starter")?.price);
assert.equal(closingsRequired(10000000, 0, {
  salePriceCents: 35000000, rateBps: 275, brokerageShareBps: 2500, feesCents: 80000
}).closings, 16);
