import { acceleratorConfig } from "@/lib/marketing/accelerator/config";
import { ACCELERATOR_PATH } from "@/lib/marketing/accelerator/shared";
import { ResourceSearch } from "@/components/marketing/resource-search";
import { FEATURE_PAGES } from "@/lib/seo/feature-pages";
import { JsonLd } from "@/components/marketing/json-ld";
import { organizationSchema } from "@/lib/seo/schema";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import {
  CORNERSTONE_ARTICLE_SLUGS,
  RESOURCE_ARTICLE_SLUGS,
  RESOURCE_ARTICLES,
  RESOURCE_EDITORIAL,
} from "@/lib/seo/resource-articles";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Real Estate CRM Guides, Demos & Comparisons",
  description:
    "Search real estate CRM workflows, compare MyARI with Follow Up Boss and HighLevel, and practice buyer follow-up in English and Spanish.",
  path: "/resources",
});

export default function ResourcesHubPage() {
  const cornerstone = CORNERSTONE_ARTICLE_SLUGS.map((slug) => RESOURCE_ARTICLES[slug]);
  const other = RESOURCE_ARTICLE_SLUGS.filter((s) => !CORNERSTONE_ARTICLE_SLUGS.includes(s)).map(
    (slug) => RESOURCE_ARTICLES[slug],
  );

  const entries = [...Object.values(RESOURCE_ARTICLES), ...Object.values(FEATURE_PAGES)].map(page => {
    const content = [page.category, page.description, ...page.sections.flatMap(s => [s.h2, ...s.paragraphs ?? [], ...s.bullets ?? []]), ...("faq" in page ? page.faq ?? [] : []).flatMap(f=>[f.q,f.a])];
    return { path: page.path, title: page.title, keywords: [...new Set(content.join(" ").toLowerCase().split(/[^\p{L}0-9]+/u))].join(" ") };
  });
  return (
    <MarketingShell contentClassName="public-prose">
      <JsonLd data={organizationSchema()} />
      <section className="hero-gradient py-8 md:py-10">
        <div className="landing-shell mx-auto max-w-[44rem] public-reading-column text-center">
          <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-rose-gold-deep">
            Resources
          </p>
          <h1 className="mt-3 font-serif text-[2.25rem] font-semibold text-ink md:text-[2.75rem]">
            Real estate CRM guides and demos
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-slate-text md:text-[17px]">
            Practice a showing follow-up, compare CRM plans or build a campaign draft.
          </p>
          <ResourceSearch entries={entries} />
          {acceleratorConfig()?.production ? (
            <div className="mt-6 rounded-2xl border border-rose-gold/20 bg-ivory p-5 text-left sm:flex sm:items-center sm:justify-between sm:gap-5">
              <div>
                <h2 className="font-serif text-xl font-semibold text-ink">Make 2027 your most organized year yet.</h2>
                <p className="mt-1 text-sm text-slate-text">Get the complimentary Realtor Business Accelerator Kit by email, with the option to receive MyARI tips, resources, and special offers.</p>
              </div>
              <Link href={ACCELERATOR_PATH} className="mt-4 inline-flex shrink-0 items-center justify-center rounded-xl bg-[#153e32] px-5 py-3 text-center text-sm font-semibold !text-white hover:bg-[#254e3d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#153e32] sm:mt-0">
                Get my complimentary kit
              </Link>
            </div>
          ) : null}
          <nav aria-label="Free tools" className="mt-4 flex flex-wrap justify-center gap-3 text-sm font-medium underline">
            <Link href="/resources/real-estate-closing-goals">Commission calculator</Link>
            <Link href="/resources/real-estate-lead-conversion-calculator">Lead calculator</Link>
            <Link href="/resources/open-house-follow-up">Open house checklist</Link>
            <Link href="/resources/real-estate-campaign-calendar">Campaign calendar</Link>
            <Link href="/resources/real-estate-crm-cost-calculator">CRM cost calculator</Link>
          </nav>
          <p className="mt-5 flex flex-wrap justify-center gap-4 text-sm font-semibold text-rose-gold-deep underline">
            <Link href="/resources/real-estate-crm-demo">CRM demo</Link>
            <Link href="/resources/myari-vs-follow-up-boss">Follow Up Boss comparison</Link>
            <Link href="/resources/myari-vs-gohighlevel">HighLevel comparison</Link>
            <Link href="/resources/seguimiento-inmobiliario-bilingue" lang="es">Guía en español</Link>
          </p>
          <p className="mt-5 text-sm text-slate-text">
            MyARI was founded by <span id="founder">Kikzeny Cartagena</span>, a bilingual real estate agent in Central Florida.
          </p>
        </div>
      </section>

      <section id="realtor-accelerator" aria-labelledby="accelerator-title" className="bg-cream py-8 md:py-10 scroll-mt-24">
        <div className="landing-shell">
          <div className="overflow-hidden rounded-2xl border border-rose-gold/20 bg-ivory md:grid md:grid-cols-2 md:items-center">
            <Image src="/resources/2027-realtor-accelerator/hero.webp" width={1440} height={960}
              alt="Emerald planner, open notebook and gold house on a warm stone desk"
              className="h-full w-full object-cover" sizes="(max-width: 767px) 100vw, 50vw" />
            <div className="p-6 md:p-8">
              <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-rose-gold-deep">Complimentary 2027 planning edition</p>
              <h2 id="accelerator-title" className="mt-2 font-serif text-[28px] font-semibold text-ink md:text-[34px]">Your best year starts here.</h2>
              <p className="mt-3 text-[16px] leading-relaxed text-slate-text">The eight-page Realtor Business Accelerator Kit includes a 30-day action plan, seven AI prompts, six follow-up templates, a weekly content plan and a printable productivity scorecard.</p>
              <p className="mt-3 text-sm text-slate-text">Created by Kikzeny Cartagena, Realtor® and founder of MyARI.</p>
              <a href="/resources/2027-realtor-accelerator/kit.pdf" download="MyARI_2027_Realtor_Business_Accelerator_Kit.pdf"
                className="mt-5 inline-flex max-w-full items-center justify-center rounded-xl bg-[#153e32] px-6 py-3 text-center text-sm font-semibold !text-white hover:bg-[#254e3d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#153e32]">
                Download your complimentary kit (PDF)
              </a>
              <p className="mt-3 text-sm text-slate-text">No email address, purchase, or subscription required.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-cream py-8 md:py-10">
        <div className="landing-shell">
          <h2 className="font-serif text-[24px] font-semibold text-ink md:text-[28px]">
            Cornerstone guides
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {cornerstone.map((article) => (
              <Link
                key={article.slug}
                href={article.path}
                className="group rounded-2xl border border-rose-gold/20 bg-ivory p-6 hover:border-rose-gold/40"
              >
                <p className="text-[12px] font-bold uppercase tracking-widest text-rose-gold-deep">
                  {article.category}
                </p>
                <h3 className="mt-2 font-serif text-[18px] font-semibold text-ink group-hover:text-rose-gold-deep">
                  {article.title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-text">{article.description}</p>
                <p className="mt-3 text-[15px] text-taupe">
                  {RESOURCE_EDITORIAL.author} ·{" "}
                  {new Date(article.publishedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}{" "}
                  · {article.readTimeMinutes} min read
                </p>
              </Link>
            ))}
          </div>

          <h2 className="mt-12 font-serif text-[24px] font-semibold text-ink md:text-[28px]">
            Workflows, comparisons and articles
          </h2>
          <ul className="mt-6 divide-y divide-outline-variant/15 rounded-2xl border border-outline-variant/15 bg-ivory">
            {other.map((article) => (
              <li key={article.slug}>
                <Link
                  href={article.path}
                  className="flex flex-col gap-1 px-6 py-5 transition-colors hover:bg-cream sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-widest text-taupe">
                      {article.category}
                    </p>
                    <h3 className="font-serif text-[17px] font-semibold text-ink">{article.title}</h3>
                  </div>
                  <span className="shrink-0 text-[15px] text-taupe">
                    {new Date(article.publishedAt).toLocaleDateString("en-US", {
                      month: "short",
                      year: "numeric",
                    })}{" "}
                    · {article.readTimeMinutes} min
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <p className="mt-10 text-center text-[15px] text-slate-text">
            Ready to put these strategies into action?{" "}
            <Link href="/lead-follow-up" className="font-semibold text-rose-gold-deep hover:underline">
              See how MyARI automates real estate lead follow-up
            </Link>
            .
          </p>
        </div>
      </section>
    </MarketingShell>
  );
}

