"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { ACCELERATOR_CAMPAIGN, ACCELERATOR_DISCLOSURE, ACCELERATOR_PDF, ACCELERATOR_VERSION } from "@/lib/marketing/accelerator/shared";
import s from "./style.module.css";

function attribution() {
  const query = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const key of ["source", "medium", "content"]) {
    const value = query.get("utm_" + key);
    if (value && /^[a-zA-Z0-9_-]{1,64}$/.test(value)) out[key] = value;
  }
  return out;
}
function event(name: string, enabled: boolean) {
  if (!enabled) return;
  // Do not transmit names, addresses, consent choices or URL parameters to analytics.
  window.gtag?.("event", name, { campaign: ACCELERATOR_CAMPAIGN, resource: "realtor_kit" });
}
export function AcceleratorForm({ analytics }: { analytics: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [requested, setRequested] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [website, setWebsite] = useState("");
  const request = useRef<{ signature: string; id: string } | null>(null);
  const submitting = useRef(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true); setMessage(""); setAccepted(false);
    const payload = { name, email, marketing, version: ACCELERATOR_VERSION, website, attribution: attribution() };
    const signature = JSON.stringify(payload);
    if (request.current?.signature !== signature) request.current = { signature, id: crypto.randomUUID() };
    try {
      const res = await fetch("/api/public/accelerator", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: request.current.id }) });
      const json = await res.json().catch(() => ({}));
      setRequested(true);
      if (!res.ok || json.success !== true) throw Error("We couldn't confirm your kit email. You can still download your copy below.");
      if (json.data?.delivery === "accepted") {
        setAccepted(true);
        event("accelerator_kit_email_accepted", analytics);
        setMessage(json.data.confirmationRequested ? "Your kit email was accepted for delivery. Check your inbox for the download and separate confirmation link. Marketing starts only if you confirm."
          : "Your kit email was accepted for delivery. Check your inbox and spam folder. You can also download it below.");
      } else {
        setMessage("Email delivery is unavailable, but your complimentary kit is ready to download below.");
      }
    } catch {
      setRequested(true);
      setMessage("We couldn't confirm your kit email. You can still download your copy below.");
    } finally { submitting.current = false; setBusy(false); }
  }

  return <form onSubmit={e => void submit(e)} className={s.form}>
    <label className={s.field} htmlFor="accelerator-name">First name (optional)</label>
    <input id="accelerator-name" name="name" type="text" placeholder="Your first name" autoComplete="given-name" maxLength={100}
      value={name} onChange={e => setName(e.target.value)} disabled={busy || accepted} />
    <label className={s.field} htmlFor="accelerator-email">Email address</label>
    <input id="accelerator-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required maxLength={254}
      value={email} onChange={e => setEmail(e.target.value)} disabled={busy || accepted} />
    <div className={s.honeypot} aria-hidden="true"><label htmlFor="accelerator-website">Website (leave blank)</label>
      <input id="accelerator-website" name="website" value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" /></div>
    <label className={s.consent}><input type="checkbox" name="marketing" checked={marketing} disabled={busy || accepted}
      onChange={e => setMarketing(e.target.checked)} />
      <span>{ACCELERATOR_DISCLOSURE} <strong>(Optional)</strong></span></label>
    <button className={s.button} type="submit" disabled={busy || accepted}>{busy ? "Sending…" : accepted ? "Kit email requested" : "Get my complimentary kit →"}</button>
    <p className={s.small}>Your email is requested to deliver the kit once. Joining our marketing list is optional. You may request the kit without subscribing. See our <Link href="/privacy">privacy policy</Link>.</p>
    {message && <p role="status" aria-live="polite" className={s.status}>{message}</p>}
    {requested && <a href={ACCELERATOR_PDF} download="MyARI_2027_Realtor_Business_Accelerator_Kit.pdf" className={s.download}
      onClick={() => event("accelerator_download_click", analytics)}>Download your complimentary PDF ↓</a>}
  </form>;
}
