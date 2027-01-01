import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageMetadata } from "@/lib/seo/metadata";
import { acceleratorConfig } from "@/lib/marketing/accelerator/config";
import { ACCELERATOR_PATH } from "@/lib/marketing/accelerator/shared";
import { AcceleratorForm } from "./form";
import s from "./style.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const config = acceleratorConfig();
  const meta = pageMetadata({
    title: "Complimentary 2027 Realtor Business Accelerator Kit",
    description: "A free 30-day business action plan, AI prompts, client follow-up templates, content ideas and a printable productivity scorecard for real estate agents.",
    path: ACCELERATOR_PATH,
  });
  return { ...meta, robots: config?.production ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { ...meta.openGraph, images: [{ url: ACCELERATOR_PATH + "/hero.webp", alt: "MyARI Realtor Business Accelerator Kit" }] } };
}
export default function AcceleratorPage() {
  const config = acceleratorConfig();
  if (!config) notFound();
  return <div className={s.page}>
    <header className={s.header}><Link href="/" className={s.brand} aria-label="MyARI homepage">MyARI</Link>
      <Link href="/resources" className={s.nav}>Explore resources</Link></header>
    <main className={s.wrap}><section className={s.hero}>
      <div><span className={s.eyebrow}>Complimentary 2027 planning edition</span>
        <h1>2027 Realtor<br/>Accelerator Kit</h1>
        <p className={s.intro}>The complimentary 2027 Realtor Business Accelerator Kit is a 30-day action plan for real estate agents, with AI prompts, follow-up templates, a content plan and a weekly productivity scorecard.</p>
        <ul className={s.list}>
          {["30 days of purposeful business-building actions", "7 ready-to-customize AI prompts for everyday real estate", "6 relationship-first follow-up templates and a content plan", "A printable weekly productivity scorecard"].map(text =>
            <li key={text}><span aria-hidden="true" className={s.check}>✓</span><span>{text}</span></li>)}
        </ul>
        <div className={s.photoWrap}><Image src={ACCELERATOR_PATH + "/hero.webp"} width={1440} height={960} priority
          className={s.photo} alt="An elegant emerald planner, open notebook and small gold house on a warm stone desk" />
          <span className={s.figureLabel}>8-page downloadable workbook</span></div>
        <p className={s.founder}>Created by <b>Kikzeny Cartagena</b> · Realtor® &amp; Founder, MyARI</p>
      </div>
      <div className={s.formCard} id="get-kit"><span className={s.eyebrow}>Your free download</span>
        <h2>Get the Realtor<br/>Business Accelerator Kit.</h2>
        <p className={s.sub}>No credit card. No obligation. A practical resource you can put to work right away.</p>
        <AcceleratorForm analytics={config.production} />
      </div>
    </section></main>
    <footer className={s.footer}><span>© 2026 MyARI · Real estate CRM and AI-powered tools.</span>
      <nav><Link href="/privacy">Privacy policy</Link> · <Link href="/contact">Contact MyARI</Link> · <Link href="/">Explore MyARI</Link></nav></footer>
  </div>;
}
