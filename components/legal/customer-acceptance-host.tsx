"use client";
import { useEffect, useRef, useState } from "react";
import { CustomerTermsCheckbox } from "./customer-terms-checkbox";
import { ACCEPTANCE_STAGE_COPY, type AcceptanceChallenge } from "@/lib/legal/acceptance-contract";
import { registerCustomerAcceptancePresenter } from "@/lib/legal/acceptance-client";

export function CustomerAcceptanceHost() {
  const dialog = useRef<HTMLDialogElement>(null);
  const resolve = useRef<((value: boolean) => void) | null>(null);
  const [challenge, setChallenge] = useState<AcceptanceChallenge | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function finish(value: boolean) {
    const done = resolve.current;
    resolve.current = null;
    setChallenge(null); setChecked(false); setBusy(false); setError("");
    dialog.current?.close();
    done?.(value);
  }
  useEffect(() => {
    const unregister = registerCustomerAcceptancePresenter((next) => new Promise((done) => {
      if (resolve.current) { done(false); return; }
      resolve.current = done;
      setChecked(false); setError(""); setChallenge(next);
    }));
    return () => { unregister(); resolve.current?.(false); resolve.current = null; };
  }, []);
  useEffect(() => {
    if (challenge && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [challenge]);
  async function accept() {
    if (!checked || busy || !challenge) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/legal/acceptance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...challenge, accepted: true }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.accepted !== true) {
        setError(data?.error ?? "Could not save your acknowledgment. Try again.");
        return;
      }
      finish(true);
    } catch { setError("Could not confirm your acknowledgment. Try again."); }
    finally { setBusy(false); }
  }
  return (
    <dialog ref={dialog} aria-labelledby="customer-acceptance-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) finish(false); }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-outline-variant/30 bg-cream p-6 text-ink shadow-card backdrop:bg-ink/50">
      {challenge && <>
        <h2 id="customer-acceptance-title" className="font-serif text-2xl font-semibold">{ACCEPTANCE_STAGE_COPY[challenge.stage]}</h2>
        <p className="my-3 text-sm">Review the linked policies. Your acknowledgment is separate from SMS or email marketing consent and does not itself authorize a payment.</p>
        <CustomerTermsCheckbox checked={checked} onChange={setChecked} disabled={busy} />
        {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button type="button" disabled={busy} onClick={() => finish(false)} className="rounded-full border border-outline-variant px-4 py-2">Not now</button>
          <button type="button" disabled={!checked || busy} onClick={() => void accept()} className="rounded-full bg-rose-gold-deep px-4 py-2 text-ivory disabled:opacity-50">{busy ? "Saving…" : "Accept and continue"}</button>
        </div>
      </>}
    </dialog>
  );
}
