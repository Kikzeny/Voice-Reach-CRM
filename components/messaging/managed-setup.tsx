"use client";
import { useEffect, useState, type FormEvent } from "react";
import { LEGAL_ENTITY, LEGAL_CONTACT_EMAIL } from "@/lib/legal/company";
import { OptInQR } from "./opt-in-qr";
import { SmsPractice } from "./sms-practice";
import type { MessagingSetup } from "@/lib/messaging/setup-schema";
const EMPTY = {
  businessName: "",
  agentName: "",
  businessEmail: "",
  businessPhone: "",
  website: "",
  privacyUrl: "",
  termsUrl: "",
  address: "",
  country: "US" as const,
  businessType: "registered_business" as const,
  channels: ["sms"] as MessagingSetup["channels"],
  useCase: "",
  consentDescription: "",
  consentAcknowledged: false,
};
const LABELS = {
  pending_verification: "Pending Verification",
  ready: "Ready",
  action_required: "Action Required",
};
type Snapshot = {
  used?:number|null;
  team?:boolean;
  allowance?:number|null;
  offer?:string|null;
  link?:string | null;
  quote?: {registration:number;monthly:number;inbound:number;outbound:number;carrier:number;limit:number;expires:string} | null;
  registration?: { state: string; label: string; number: string | null };
  saved: { setup: MessagingSetup; savedAt: string } | null;
  channels: { channel: string; state: keyof typeof LABELS; reason: string }[];
};
export function ManagedMessagingSetup() {
  const [form, setForm] = useState<
    Omit<MessagingSetup, "consentAcknowledged"> & {
      consentAcknowledged: boolean;
    }
  >(EMPTY);
  const [edited, setEdited] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [busy, setBusy] = useState(true),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/messaging/setup", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(async (data) => {
        if (active) {
          setSnapshot(data);
          if (data.saved) setForm(data.saved.setup);
          else if (data.team) {
            // Do not borrow a real-estate Brand Kit for the separate MyARI support sender.
            setForm({
              ...EMPTY,
              businessName: LEGAL_ENTITY,
              businessEmail: LEGAL_CONTACT_EMAIL,
              website: "https://www.myari.io",
              privacyUrl: "https://www.myari.io/privacy",
              termsUrl: "https://www.myari.io/terms",
              useCase: "MyARI provides account access, workspace setup and support ticket updates to existing subscribers who request help. No promotions or real estate marketing.",
              consentDescription: "Existing subscribers review the optional MyARI service disclosure and text JOIN with the displayed code from their registered phone. Frequency varies. Message and data rates may apply. STOP opts out. HELP requests help.",
            });
          } else {
            const kit = await fetch("/api/settings/brand-kit", {cache:"no-store"})
              .then(r => r.ok ? r.json() : null).then(r=>r?.kit).catch(()=>null);
            if (active && kit) setForm(old=>({...old,
              agentName:kit?.agentName||"", businessName:kit?.businessName||"",
              businessEmail:kit?.email||"", businessPhone:kit?.phone||"",
              address:kit?.address||"", website:kit?.website||""}));
          }
        }
      })
      .catch(() => {
        if (active)
          setNotice(
            "Setup is unavailable or could not be loaded. Please retry before entering details.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const state = snapshot?.registration?.state;
  useEffect(() => {
    if (busy || !snapshot || !["submitted","pending"].includes(state || "")) return;
    const controller = new AbortController();
    const timer = setInterval(async () => {
      if (document.hidden) return;
      if (snapshot.registration?.number) {
        const update = await fetch("/api/messaging/setup?refresh=sender",{method:"POST",signal:controller.signal}).catch(()=>null);
        if (!update?.ok && !controller.signal.aborted) setNotice("Sender status unavailable. We’ll check again automatically.");
      }
      const data = await fetch("/api/messaging/setup",{cache:"no-store",signal:controller.signal})
        .then(r=>r.ok?r.json():null).catch(()=>null);
      if (data && !controller.signal.aborted) setSnapshot(data);
    },60000);
    return ()=>{clearInterval(timer);controller.abort();};
  },[busy,snapshot,state]);
  const quote = snapshot?.quote;
  const usd = (n:number) => (n/1000000).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:6});
  async function register() {
    if (!snapshot?.offer || busy || edited) return;
    setBusy(true);
    const result = await fetch("/api/messaging/setup?action=register",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(snapshot.offer)}).catch(()=>null);
    setNotice(result?.ok?"Registration submitted. Sending remains off.":"Submission is unconfirmed. Check sender status before trying again.");
    const updated = await fetch("/api/messaging/setup",{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
    setSnapshot(updated || {...snapshot,offer:null});
    setBusy(false);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/messaging/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      setForm(data.saved.setup);
      setEdited(false);
      setSnapshot((old) => (old ? { ...old, offer:null, link:null, quote:null, saved: data.saved } : old));
      setNotice("Your setup details are saved.");
      const refreshed = await fetch("/api/messaging/setup", { cache: "no-store" })
        .then(response => response.ok ? response.json() : null)
        .catch(() => null);
      if (refreshed) setSnapshot(refreshed);
      else setNotice("Your setup details are saved. Reload to check current sender status.");
    } catch {
      setNotice(
        "We could not save these details. Your entries are still here; check the fields and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  const field = (
    name:
      | "businessName"
      | "agentName"
      | "businessEmail"
      | "businessPhone"
      | "website"
      | "privacyUrl"
      | "termsUrl"
      | "address",
    label: string,
    type = "text",
  ) => (
    <label key={name} className="grid gap-2 text-sm text-ink">
      {label}
      <input
        required
        type={type}
        value={form[name]}
        autoComplete={({ businessPhone: "tel", businessEmail: "email", agentName: "name", businessName: "organization", address: "street-address", website: "url", privacyUrl: "off", termsUrl: "off" })[name]}
        maxLength={name.includes("Url") || name === "website" ? 500 : name === "businessEmail" ? 254 : name === "address" ? 300 : 160}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
        className="min-h-11 rounded-xl border border-outline-variant/30 bg-white px-3 py-2 focus:outline-2 focus:outline-rose-gold"
      />
    </label>
  );
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
      <header>
        <p className="text-xs uppercase tracking-[0.2em] text-rose-gold-deep">
          MyARI managed messaging
        </p>
        <h1 className="mt-2 font-serif text-3xl text-ink sm:text-4xl">
          Set up messaging
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-text">
          Tell us about your business. MyARI manages provider setup and sender
          review—you do not need a Twilio, Resend or Slybroadcast account.
        </p>
      </header>
      <div className="grid gap-3 sm:grid-cols-3">
        {snapshot?.channels.map((c) => (
          <section
            key={c.channel}
            className="rounded-2xl border border-outline-variant/20 bg-white p-4"
          >
            <h2 className="font-serif text-xl capitalize">
              {c.channel === "sms" ? "SMS" : c.channel}
            </h2>
            <p className="mt-2 text-sm font-semibold text-rose-gold-deep">
              {LABELS[c.state]}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-text">
              {c.reason}
            </p>
          </section>
        ))}
      </div>
      <section
        aria-label="SMS registration"
        className="rounded-2xl border border-outline-variant/20 bg-white p-5"
      >
        <h2 className="font-serif text-2xl">Your dedicated SMS sender</h2>
        <p className="mt-2 font-semibold text-rose-gold-deep">
          {snapshot?.registration?.label || "Registration required"}
        </p>
        <p className="mt-2 text-sm text-slate-text">
          {snapshot?.registration?.number ||
            "No number assigned. Numbers are requested and reviewed separately; saving does not purchase one."}
        </p>
        <p className="mt-2 text-sm text-slate-text">
          Provider approval is independently verified. Your questionnaire cannot
          approve a brand or campaign. MyARI is your software provider; your
          authorized business is the sender.
        </p>
      </section>
      <section className="space-y-3 rounded-2xl border bg-white p-5 text-sm" aria-label="Next step">
        <h2 className="font-serif text-xl">Next step</h2>
        <p>{!snapshot?.saved ? "Review your Brand Kit details below and fill in the blanks. Saving is free." :
          state==="rejected" || state==="incomplete" ? "Check your business name, website and permission details, then save corrections." :
          state==="suspended" ? "Sending is paused. Contact support about the sender restriction." :
          state==="submitted" || state==="pending" ? "Your registration status refreshes here automatically. No need to submit again." :
          snapshot.link ? "Share your service opt-in link with existing customers. They confirm from their phone." :
          state==="approved" ? "Sender approved. Sending remains off until delivery and spending controls are verified." :
          "Your answers are saved. Registration has not been confirmed. Check sender status above."}</p>
        {snapshot?.link && <div className="flex flex-wrap items-center gap-3">
          <OptInQR path={snapshot.link}/>
          <a className="underline" href={snapshot.link}>Preview opt-in form</a>
          <button type="button" className="rounded-full border px-4 py-2" onClick={async()=>{
            const url = new URL(snapshot.link!,window.location.origin).href;
            try { await navigator.clipboard.writeText(url); setNotice("Link copied."); }
            catch { setNotice(url); }
          }}>Copy opt-in link</button>
        </div>}
        <h3 className="font-semibold">SMS costs</h3>
        {snapshot?.allowance!=null && <p>Complimentary premium · {usd(snapshot.allowance)} monthly workspace allowance shared across paid services. <a className="underline" href="/dashboard/settings/internal-access">Check usage</a></p>}
        <p>{quote ? <>Registration {usd(quote.registration)} once · Monthly {usd(quote.monthly)} · Per segment {usd(quote.outbound)} sent / {usd(quote.inbound)} received · Carrier fee up to {usd(quote.carrier)} per segment · Monthly service check-in limit {usd(quote.limit)}. Quote expires {new Date(quote.expires).toLocaleDateString()}.</> :
          "Setup and practice cost $0. Registration, monthly sender, incoming and outgoing segment rates and carrier fees are awaiting a quote. No purchase is made here."}</p>
        {quote && snapshot?.used!=null && <p>Service texts this month · {usd(snapshot.used)} reserved · {usd(Math.max(0,quote.limit-snapshot.used))} remaining. Includes submissions awaiting a delivery result.</p>}
        {edited && snapshot?.offer && <p role="status">Save your changes and review the updated rates before registering.</p>}
        {!edited && quote && snapshot?.offer && <div className="space-y-2">
          <p>Register the saved Customer Care program for {snapshot.saved?.setup.businessName} at the rates above. This authorizes registration and recurring fees only. Sending stays off.</p>
          <button type="button" disabled={busy} className="rounded-full border px-4 py-2" onClick={()=>void register()}>Accept rates and register sender</button>
        </div>}
        <p>Long texts and emoji can use more segments. Check the segment count in practice below.</p>
      </section>
      <SmsPractice />
      {notice && <p role="status" className="break-all text-sm">{notice}</p>}
      <form
        onChangeCapture={() => setEdited(true)}
        onSubmit={save}
        className="rounded-2xl border border-outline-variant/20 bg-white p-5 sm:p-6"
      >
        <fieldset disabled={busy || !snapshot} className="space-y-5">
          <h2 className="font-serif text-2xl">Business & sender details</h2>
          {snapshot?.team && !snapshot.saved && <p>MyARI subscriber support only. Verify the legal name, representative, business phone and address before saving. Keep the separate KikRealty number out of this program.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("businessName", "Legal business or trading name")}
            {field("agentName", "Agent name")}
            {field("businessEmail", "Business email", "email")}
            {field("businessPhone", "Business phone (+country code)", "tel")}
            {field("website", "Business website", "url")}
            {field("address", "Business mailing address")}
            {field("privacyUrl", "Privacy policy URL", "url")}
            {field("termsUrl", "Terms URL", "url")}
          </div>
          <label className="grid gap-2 text-sm">
            Business type
            <select
              aria-label="Business type"
              value={form.businessType}
              onChange={(e) =>
                setForm({
                  ...form,
                  businessType: e.target
                    .value as MessagingSetup["businessType"],
                })
              }
              className="min-h-11 rounded-xl border border-outline-variant/30 bg-white px-3"
            >
              <option value="registered_business">Registered business</option>
              <option value="sole_proprietor">Sole proprietor</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Legally responsible sender
            <select
              aria-label="Legally responsible sender"
              value={form.responsibleParty || "agent"}
              onChange={(e) =>
                setForm({
                  ...form,
                  responsibleParty: e.target
                    .value as MessagingSetup["responsibleParty"],
                })
              }
              className="min-h-11 rounded-xl border border-outline-variant/30 bg-white px-3"
            >
              <option value="agent">Agent business</option>
              <option value="team">Team business</option>
              <option value="brokerage">Brokerage</option>
            </select>
          </label>
          <details className="space-y-3">
            <summary className="cursor-pointer text-sm font-medium">Additional registration details (optional)</summary>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm">
              Brokerage affiliation (optional)
              <input
                value={form.brokerageName || ""}
                maxLength={160}
                onChange={(e) =>
                  setForm({ ...form, brokerageName: e.target.value })
                }
                className="min-h-11 rounded-xl border p-3"
              />
            </label>
            <label className="grid gap-2 text-sm">
              Public opt-in URL (optional)
              <input
                type="url"
                value={form.optInUrl || ""}
                onChange={(e) =>
                  setForm({ ...form, optInUrl: e.target.value || undefined })
                }
                className="min-h-11 rounded-xl border p-3"
              />
            </label>
          </div>
          <label className="grid gap-2 text-sm">
            Authority to message for this business
            <textarea
              maxLength={1000}
              value={form.authorizationDescription || ""}
              onChange={(e) =>
                setForm({ ...form, authorizationDescription: e.target.value })
              }
              className="rounded-xl border p-3"
            />
          </label>
          <label className="grid gap-2 text-sm">
            Representative messages
            <textarea
              maxLength={1200}
              value={form.messageSamples || ""}
              onChange={(e) =>
                setForm({ ...form, messageSamples: e.target.value })
              }
              className="rounded-xl border p-3"
            />
          </label>
          </details>
          <fieldset>
            <legend className="mb-2 text-sm">
              Channels you would like to use
            </legend>
            <div className="flex flex-wrap gap-4">
              {(["sms", "email", "voicemail"] as const).map((channel) => (
                <label
                  key={channel}
                  className="flex min-h-11 items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={form.channels.includes(channel)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        channels: e.target.checked
                          ? [...form.channels, channel]
                          : form.channels.filter((x) => x !== channel),
                      })
                    }
                  />
                  {channel === "sms"
                    ? "SMS"
                    : channel === "email"
                      ? "Email"
                      : "Voicemail (subject to provider approval)"}
                </label>
              ))}
            </div>
          </fieldset>
          {!form.useCase && !form.consentDescription && <button type="button" className="rounded-full border px-4 py-2 text-sm"
            onClick={()=>setForm({...form,useCase:"Customer service replies and check-ins for existing customers who request text updates. No promotions.",
            consentDescription:"Customers review our branded disclosure, choose SMS, and confirm by texting the displayed code from their own phone."})}>
            Use the Customer Care form and service messages
          </button>}
          <label className="grid gap-2 text-sm">
            What will you send?
            <textarea
              required
              minLength={20}
              maxLength={1200}
              rows={3}
              value={form.useCase}
              onChange={(e) => setForm({ ...form, useCase: e.target.value })}
              className="rounded-xl border border-outline-variant/30 p-3"
            />
          </label>
          <label className="grid gap-2 text-sm">
            How do your contacts give permission?
            <textarea
              required
              minLength={20}
              maxLength={1200}
              rows={3}
              value={form.consentDescription}
              onChange={(e) =>
                setForm({ ...form, consentDescription: e.target.value })
              }
              className="rounded-xl border border-outline-variant/30 p-3"
            />
          </label>
          <label className="flex items-start gap-3 text-sm leading-relaxed">
            <input
              required
              type="checkbox"
              checked={form.consentAcknowledged}
              onChange={(e) =>
                setForm({ ...form, consentAcknowledged: e.target.checked })
              }
              className="mt-1"
            />
            I will send only with appropriate permission, respect opt-outs and
            use only my approved sender and registered message types.
          </label>
          <p className="text-sm text-slate-text">
            Provider registration, dedicated-number and carrier charges will be
            quoted for your approval before any paid provisioning. Saving does
            not authorize charges.
          </p>
          <p className="text-sm text-slate-text">
            US setup is supported in this first phase. Do not enter provider
            credentials, tax IDs or Social Security numbers here. Saving this
            questionnaire does not purchase a number, register a paid campaign,
            approve a sender or start delivery.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              disabled={busy || !snapshot}
              className="min-h-11 rounded-full bg-rose-gold-deep px-6 py-3 text-sm text-white disabled:opacity-50"
            >
              {busy ? "Please wait…" : "Save setup details"}
            </button>
            {snapshot?.saved ? (
              <span className="text-sm text-taupe">
                Saved {new Date(snapshot.saved.savedAt).toLocaleDateString()}
              </span>
            ) : null}
          </div>
        </fieldset>
      </form>
      {!snapshot && !busy ? (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 rounded-full border border-outline-variant/30 px-5 text-sm"
        >
          Retry loading setup
        </button>
      ) : null}
    </main>
  );
}

