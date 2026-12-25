import { PracticePanel } from "./practice-panel";
import { WalkthroughButton, WalkthroughProvider } from "./public-walkthrough";
import Link from "next/link";
import { Breadcrumbs } from "@/components/marketing/breadcrumbs";
import { JsonLd } from "@/components/marketing/json-ld";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { StartFreeButton } from "@/components/landing/start-free-button";
import { trialCtaLabel } from "@/lib/marketing/site-offer";
import { RESOURCE_EDITORIAL, type ResourceArticle } from "@/lib/seo/resource-articles";
import { articleSchema, breadcrumbSchema, faqPageSchema } from "@/lib/seo/schema";

type ResourceArticlePageProps = {
  article: ResourceArticle;
};

export function ResourceArticlePage({ article }: ResourceArticlePageProps) {
  const spanish = article.lang === "es";
  const plan = ["solo-real-estate-crm", "new-agent-crm", "real-estate-crm-cost-calculator"].includes(article.slug) ? "starter" : article.slug === "small-team-real-estate-crm" ? "pro" : "growth";
  const schema = [
    ...(article.faq?.length ? [faqPageSchema(article.faq)] : []),
    articleSchema({
      title: article.title,
      description: article.description,
      path: article.path,
      publishedAt: article.publishedAt,
      modifiedAt: article.updatedAt ?? article.publishedAt,
      authorName: article.author,
      language: article.lang,
    }),
    breadcrumbSchema([
      { name: "Home", path: "/" },
      { name: "Resources", path: "/resources" },
      { name: article.title, path: article.path },
    ]),
  ];

  return (
    <MarketingShell contentClassName="public-prose">
      <JsonLd data={schema} />
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Resources", href: "/resources" },
          { label: article.title },
        ]}
      />

      <article lang={article.lang} className="bg-cream pb-12 md:pb-16">
        <header className="landing-shell mx-auto max-w-[44rem] public-reading-column py-8 md:py-12">
          <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-rose-gold-deep">
            {article.category}
          </p>
          <h1 className="mt-3 font-serif text-[2rem] font-semibold leading-tight text-ink md:text-[2.5rem] lg:text-[2.75rem]">
            {article.title}
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-slate-text md:text-[17px]">
            {article.description}
          </p>
          <p className="mt-4 text-[15px] text-taupe">
            {spanish ? "Por" : "By"} {article.author ?? RESOURCE_EDITORIAL.author} ·{" "}
            {new Date(article.publishedAt).toLocaleDateString(spanish ? "es-US" : "en-US", {
              timeZone: "UTC",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
            {article.updatedAt ? (
              <>
                {" "}
                · Updated{" "}
                {new Date(article.updatedAt).toLocaleDateString(spanish ? "es-US" : "en-US", {
              timeZone: "UTC",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </>
            ) : null}{" "}
            · {article.readTimeMinutes} {spanish ? "min de lectura" : "min read"}
          </p>
          <p className="mt-2 text-[15px] italic text-taupe">
            {article.editorialNote ?? RESOURCE_EDITORIAL.editorialNote}
          </p>
        </header>

        <div className="landing-shell mx-auto max-w-[44rem] public-reading-column space-y-10">
          <PracticePanel slug={article.slug} key={article.slug} />
          {article.slug === "real-estate-crm-demo" || article.slug === "seguimiento-inmobiliario-bilingue" ? (
            <aside className="rounded-2xl border border-outline-variant/15 bg-ivory p-5 md:p-6" aria-label={spanish ? "Próximo paso" : "Next step"}>
              <p className="text-[16px] leading-relaxed text-slate-text">
                {spanish
                  ? "Practica con datos ficticios antes de importar contactos. La demostración está en inglés; no envía mensajes."
                  : "Try the workflow with fictional data. If it fits your daily routine, compare the current plans and check the available trial options before importing contacts."}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                {spanish ? (
                  <Link href="/resources/real-estate-crm-demo" className="font-semibold text-rose-gold-deep underline">Ver la demostración</Link>
                ) : null}
                <Link href="/pricing" className="font-semibold text-rose-gold-deep underline">{spanish ? "Consultar planes y precios" : "Compare plans and trial options"}</Link>
              </div>
            </aside>
          ) : null}
          {article.sections.map((section) => (
            <section key={section.h2 ?? section.h3 ?? section.paragraphs?.[0]?.slice(0, 40)}>
              {section.h2 ? (
                <h2 className="font-serif text-[24px] font-semibold text-ink md:text-[28px]">{section.h2}</h2>
              ) : null}
              {section.h3 ? (
                <h3 className="font-serif text-[20px] font-semibold text-ink md:text-[22px]">{section.h3}</h3>
              ) : null}
              {section.paragraphs?.length ? (
                <div className={`space-y-4 ${section.h2 || section.h3 ? "mt-4" : ""}`}>
                  {section.paragraphs.map((p) => (
                    <p key={p.slice(0, 48)} className="text-[16px] leading-relaxed text-slate-text md:text-[17px]">
                      {p}
                    </p>
                  ))}
                </div>
              ) : null}
              {section.bullets ? (
                <ul
                  className={`list-disc space-y-2 pl-5 text-[16px] leading-relaxed text-slate-text ${section.h2 || section.h3 || section.paragraphs?.length ? "mt-4" : ""}`}
                >
                  {section.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
          {article.faq?.length ? <section>
            <h2 className="font-serif text-2xl font-semibold text-ink">{spanish ? "Preguntas frecuentes" : "Frequently asked questions"}</h2>
            {article.faq.map(({q,a}) => <details key={q} className="mt-4 rounded-xl bg-ivory p-5">
              <summary className="cursor-pointer font-semibold text-ink">{q}</summary>
              <p className="mt-3 leading-relaxed text-slate-text">{a}</p>
            </details>)}
          </section> : null}
        </div>

        {(article.citations ?? RESOURCE_EDITORIAL.defaultCitations).length ? (
          <aside className="landing-shell mx-auto mt-12 max-w-[44rem] public-reading-column rounded-2xl border border-outline-variant/15 bg-cream p-6 md:p-8">
            <h2 className="font-serif text-[20px] font-semibold text-ink">Further reading (external)</h2>
            <ul className="mt-4 space-y-2 text-[15px] text-slate-text">
              {(article.citations ?? RESOURCE_EDITORIAL.defaultCitations).map((c) => (
                <li key={c.label}>
                  {c.href ? (
                    <a href={c.href} className="font-medium text-rose-gold-deep hover:underline" rel="noopener noreferrer">
                      {c.label}
                    </a>
                  ) : (
                    c.label
                  )}
                </li>
              ))}
            </ul>
          </aside>
        ) : null}

        <aside className="landing-shell mx-auto mt-12 max-w-[44rem] public-reading-column rounded-2xl border border-outline-variant/15 bg-ivory p-6 md:p-8">
          <h2 className="font-serif text-[20px] font-semibold text-ink">{spanish ? "Más recursos de MyARI" : "Related from MyARI"}</h2>
          <ul className="mt-4 space-y-2">
            {article.productLinks.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="font-medium text-rose-gold-deep hover:underline">
                  {link.anchor} →
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <div className="landing-shell mx-auto mt-10 max-w-[44rem] public-reading-column text-center">
          <div className="mb-5 flex flex-wrap items-center justify-center gap-4" lang="en">
            <WalkthroughProvider><WalkthroughButton /></WalkthroughProvider>
            <Link href="/contact" className="font-medium text-rose-gold-deep underline">{spanish ? "Solicitar una demostración" : "Ask about MyARI"}</Link>
          </div>
          <StartFreeButton location={`article-${article.slug}`} planId={plan} label={trialCtaLabel("Start " + plan[0].toUpperCase() + plan.slice(1))} showArrow />
        </div>
      </article>
    </MarketingShell>
  );
}
