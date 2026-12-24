"use client";
import { useEffect, useState } from "react";
import s from "../style.module.css";

export function PreferenceForm() {
  const [choice, setChoice] = useState<{ action: "confirm" | "unsubscribe"; token: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    const match = /^(confirm|unsubscribe)=([a-f0-9]{64})$/.exec(hash);
    if (match) {
      setChoice({ action: match[1] as "confirm" | "unsubscribe", token: match[2] });
      window.history.replaceState(null, "", window.location.pathname);
    }
    setLoaded(true);
  }, []);
  async function submit() {
    if (!choice || busy || done) return;
    setBusy(true);
    try {
      const response = await fetch("/api/public/accelerator/preferences", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(choice) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.success !== true) throw Error();
      setDone(true); setMessage(choice.action === "confirm" ? "Your MyARI marketing email preference is confirmed." : "You are unsubscribed from MyARI marketing email.");
    } catch { setMessage("This preference could not be updated. Please reopen your original link or contact hello@myari.io."); }
    finally { setBusy(false); }
  }
  return <div>
    {!loaded ? <p>Loading your preference link…</p> : !choice ? <p>Open the preference link from your MyARI email.</p> :
      <><p>{choice.action === "confirm" ? "Confirm that you want to receive MyARI tips, product updates and occasional offers." : "Stop receiving MyARI marketing emails."}</p>
      <button className={s.button} disabled={busy || done} onClick={() => void submit()}>{busy ? "Saving…" : done ? "Preference updated" : choice.action === "confirm" ? "Confirm my email subscription" : "Unsubscribe"}</button></>}
    {message && <p className={s.status} role="status">{message}</p>}
  </div>;
}
