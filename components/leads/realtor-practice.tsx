"use client";
import { useState } from "react";
import Link from "next/link";
import { emptyPractice, practiceIntake, stopPractice, practiceEligibility, realtorDraft, type Language, type LeadEvent, type StopReason } from "@/lib/leads/realtor-draft";

export function RealtorPractice() {
  const [state, setState] = useState(emptyPractice);
  const [language, setLanguage] = useState<Language>("en");
  const [days, setDays] = useState(2);
  const workspace = { owner: "practice-workspace", agent: "practice-agent" };
  const lead = state.leads[0];
  const draft = realtorDraft(language, days);
  function receive(channel: LeadEvent, authenticated = true, otherWorkspace = false) {
    setState(s => practiceIntake(s, workspace, { ...workspace, owner: otherWorkspace ? "other-practice-workspace" : workspace.owner, authenticated, channel, language }));
  }
  function stop(reason: StopReason) { setState(s => stopPractice(s, workspace, reason)); }
  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-8">
    <header><p className="text-sm font-semibold text-rose-gold-deep">Lead automation · Practice only</p>
      <h1 className="font-serif text-3xl">Realtor.com inquiry workflow</h1>
      <p>Try fictional API and email delivery, review bilingual follow-up drafts, and practice stopping a sequence. No live connection, contacts, sends, costs or account changes.</p></header>
    <section className="rounded-2xl border border-outline-variant/30 bg-white p-5 space-y-4">
      <h2 className="font-serif text-xl">1. Receive and organize</h2>
      <div className="flex flex-wrap gap-2">{(["api","email"] as const).map(channel => <button key={channel} className="rounded-lg border px-4 py-2" onClick={() => receive(channel)}>Simulate {channel === "api" ? "API" : "email backup"}</button>)}
        <button className="rounded-lg border px-4 py-2" onClick={() => receive("api",false)}>Reject unauthenticated fixture</button>
        <button className="rounded-lg border px-4 py-2" onClick={() => receive("email",true,true)}>Reject other workspace</button>
        <button className="rounded-lg border px-4 py-2" onClick={() => setState(emptyPractice())}>Reset practice</button></div>
      <p role="status">{state.leads.length} unique inquiries · {state.duplicates} duplicates · {state.rejected} rejected · {lead?.stopped === "booking" ? 1 : 0} simulated bookings</p>
      {lead && <div className="rounded-lg bg-ivory p-4"><strong>{lead.property}</strong><p>{lead.inquiry} · {lead.source} · {lead.channels.join(" + ")}</p><p>{lead.email} · Assigned fictional agent · {lead.language.toUpperCase()}</p><p>{practiceEligibility(lead).reason}</p></div>}
    </section>
    <section className="rounded-2xl border border-outline-variant/30 bg-white p-5 space-y-4">
      <h2 className="font-serif text-xl">2. Prepare response drafts</h2>
      <div className="flex flex-wrap gap-4"><label>Language <select className="ml-2 rounded border p-2" value={language} onChange={e => setLanguage(e.target.value === "es" ? "es" : "en")}><option value="en">English</option><option value="es">Español</option></select></label>
      <label>Follow-up in days <input type="number" className="ml-2 w-20 rounded border p-2" min={1} max={14} value={days} onChange={e => setDays(Math.min(14,Math.max(1,Math.floor(Number(e.target.value) || 1))))}/></label></div>
      <p>All steps are agent review tasks, not send actions. Booking placeholders require an authorized Calendar link.</p>
      <ol className="space-y-3">{draft.steps.map(step => <li key={step.id} className="rounded-lg border p-3"><strong>{step.dayLabel} · {step.title}</strong><p className="whitespace-pre-wrap text-sm">{step.description}</p></li>)}</ol>
      <Link className="inline-block underline text-rose-gold-deep" href={"/dashboard/campaigns?new=1&premium=realtor-inquiry-"+language+"#campaign-builder"}>Open reusable {language === "en" ? "English" : "Spanish"} template in Campaign Studio (default timing) →</Link>
    </section>
    <section className="rounded-2xl border border-outline-variant/30 bg-white p-5 space-y-4">
      <h2 className="font-serif text-xl">3. Stop and track</h2><p>Never infer consent from the inquiry source. No outbound eligibility is granted in this practice.</p>
      <div className="flex flex-wrap gap-2">{(["reply","booking","opt-out"] as const).map(reason => <button key={reason} disabled={!lead} className="rounded-lg border px-4 py-2 disabled:opacity-50" onClick={() => stop(reason)}>Simulate {reason}</button>)}</div>
      <p role="status">{practiceEligibility(lead).reason} · outbound 0 · provider cost $0</p>
      <div className="flex flex-wrap gap-4 text-rose-gold-deep underline"><Link href="/dashboard/contacts">Contacts</Link><Link href="/dashboard/tasks">Tasks</Link><Link href="/dashboard/calendar">Calendar</Link><Link href="/dashboard/activity">Activity</Link></div>
    </section>
    <p className="text-sm">Direct API eligibility is limited to Connections Plus and Market VIP; email backup remains required. <a className="underline" href="https://support.realtor.com/s/lead-api-quick-start">Official setup guide</a>. Provider setup and real intake are not enabled.</p>
  </main>;
}
