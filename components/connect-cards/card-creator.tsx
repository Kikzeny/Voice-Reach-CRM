"use client";

import { useUser } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { dayKey, encodeCard, normalizeCard, palettes, themeNames, type Card, type Occasion } from "@/public/connect-cards/model.js";
import styles from "./creator.module.css";

const initial: Card = {name:"",business:"",phone:"",occasion:"newyear",language:"en",palette:"evergreen",start:""};

function Creator() {
  const [draft, setDraft] = useState<Card>(initial);
  const [status, setStatus] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
    setDraft(v => ({...v,start:dayKey()}));
  }, []);
  const change = <K extends keyof Card>(key: K, value: Card[K]) => {
    setDraft(v => ({...v,[key]:value}));
    setStatus("");
  };
  const fragment = encodeCard(draft);
  const previewFragment = fragment ?? encodeCard({...draft,name:"Your Name",business:"Your Brokerage",phone:"+12025550100",start:draft.start || "2026-12-29"});
  const url = origin && fragment ? origin + "/connect-cards/card.html" + fragment : "";
  const copy = async (value: string, description: string) => {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); setStatus(description); }
    catch { setStatus("Clipboard unavailable. Select and copy the card link manually."); }
  };
  return (
    <section className={styles.studio}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>MyARI Connect Cards</p>
        <h1>Make staying in touch feel personal.</h1>
        <p>Create an interactive, four-day greeting in minutes. Share it yourself by email or an eligible messaging channel.</p>
      </header>
      <div className={styles.layout}>
        <div className={styles.panel}>
          <h2>Customize your card</h2>
          <div className={styles.fields}>
            <label>Occasion<select value={draft.occasion} onChange={e=>change("occasion",e.target.value as Occasion)}>{Object.entries(themeNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
            <label>First surprise opens<input type="date" min="2000-01-01" max="2099-12-28" value={draft.start} onChange={e=>change("start",e.target.value)} /></label>
            <label>Language<select value={draft.language} onChange={e=>change("language",e.target.value as Card["language"])}><option value="en">English</option><option value="es">Español</option></select></label>
            <label>Color palette<select value={draft.palette} onChange={e=>change("palette",e.target.value as Card["palette"])}>{palettes.map(p=><option key={p} value={p}>{p.charAt(0).toUpperCase()+p.slice(1)}</option>)}</select></label>
            <label className={styles.wide}>Your public professional name<input value={draft.name} autoComplete="name" maxLength={60} placeholder="Name shown on your card" onChange={e=>change("name",e.target.value)} /></label>
            <label className={styles.wide}>Business / brokerage<input value={draft.business} maxLength={80} placeholder="Business name and required brokerage disclosure" onChange={e=>change("business",e.target.value)} /></label>
            <label className={styles.wide}>Public business phone<input type="tel" value={draft.phone} autoComplete="tel" maxLength={24} placeholder="+1 555 555 0100" onChange={e=>change("phone",e.target.value)} /></label>
          </div>
          <p className={styles.help}>Include your full international dialing code (e.g. +1). Use only professional contact details you intend to share publicly. Do not include client names, private information, or credentials.</p>
          <p className={styles.help}>All surprises unlock on the recipient’s local calendar dates. The card is a public, forwardable link, not verified identity or confidential storage.</p>
          <h2>Share your card</h2>
          <p className={styles.help}>Copy the link or a ready-to-share greeting. This tool never sends messages, enrolls contacts, or consumes messaging credits.</p>
          {!normalizeCard(draft) && <p role="status" className={styles.help}>Complete the public name, business, phone and date to generate your link.</p>}
          <label className={styles.linkLabel}>Shareable link<input readOnly value={url} onFocus={e=>e.currentTarget.select()} placeholder="Complete your card details above" aria-label="Shareable card link" /></label>
          <div className={styles.actions}>
            <button type="button" disabled={!url} onClick={()=>void copy(url,"Card link copied.")}>Copy link</button>
            <button type="button" disabled={!url} onClick={()=>void copy((draft.language==="es"?"Te preparé una pequeña sorpresa. Ábrela aquí: ":"I made a little surprise for you. Open it here: ")+url,"Greeting copied.")}>Copy greeting</button>
            {url && <a href={url} target="_blank" rel="noopener noreferrer">Open card</a>}
          </div>
          <p className={styles.help}>Use your existing consent and sender settings when sharing. Long links can use multiple SMS segments; normal provider and plan charges may apply. No per-recipient tracking or automatic reminders are included.</p>
          <p role="status" className={styles.status}>{status}</p>
        </div>
        <div className={styles.preview}>
          <h2>Live card preview</h2>
          <p>{fragment?"Your shareable card":"Sample details only — not shareable yet"}</p>
          {previewFragment && <iframe title="Interactive Connect Card preview" src={"/connect-cards/card.html"+previewFragment} referrerPolicy="no-referrer" className={styles.frame} />}
        </div>
      </div>
    </section>
  );
}
export function CardCreator() {
  const {isLoaded,user}=useUser();
  if (!isLoaded) return <p role="status">Loading Connect Cards…</p>;
  if (!user) return <p>Sign in to create a Connect Card.</p>;
  return <Creator key={user.id} />;
}
