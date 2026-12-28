"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  OWNER_SMS,
  OWNER_SMS_DISCLOSURES,
} from "@/lib/messaging/owner-sms/program";
export function OwnerSmsForm() {
  const [isolated, setIsolated] = useState(false);
  useEffect(() => {
    // A hard navigation applies this route's CSP if advertising scripts loaded on a prior SPA page.
    if (window.fbq || window.gtag) {
      window.location.replace(window.location.href);
      return;
    }
    setIsolated(true);
  }, []);
  const [phone, setPhone] = useState("");
  const [service, setService] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const operation = useRef<string | null>(null);
  const inflight = useRef(false);
  function changed() {
    operation.current = null;
    setSaved(false);
    setMessage("");
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setSaved(false);
    setMessage("Saving your preferences…");
    operation.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/public/sms-consent/kikrealty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: operation.current,
          phone,
          service,
          marketing,
          version: OWNER_SMS.version,
          website: String(
            new FormData(event.currentTarget).get("website") || "",
          ),
        }),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (
        !response.ok ||
        result.success !== true ||
        result.data?.saved !== true
      )
        throw Error("not_saved");
      setSaved(true);
      setMessage(
        service || marketing
          ? `Preferences saved. Receipt ${result.data.receiptId}. No message was sent. Your submission requires review before SMS can be authorized.`
          : `Preferences saved. No SMS consent was granted and no message was sent. Receipt ${result.data.receiptId}.`,
      );
    } catch {
      setMessage(
        "Save failed. Your choices are still here. Please retry; do not assume consent was saved.",
      );
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }
  if (!isolated)
    return (
      <p role="status">Preparing your private communication preferences…</p>
    );
  return (
    <form
      onSubmit={submit}
      className="mt-8 rounded-2xl border border-outline-variant/25 bg-white p-6 shadow-sm"
      aria-label="Real estate SMS preferences"
    >
      <h2 className="font-serif text-2xl">Your communication preferences</h2>
      <p className="mt-3">
        Both SMS choices are optional and unchecked. You can contact the
        business or purchase services without agreeing to SMS.
      </p>
      <fieldset disabled={busy} className="mt-5 space-y-5">
        <label className="block font-medium">
          Mobile number{" "}
          <input
            type="tel"
            autoComplete="tel"
            name="phone"
            required
            maxLength={32}
            value={phone}
            onChange={(e) => {
              const nextPhone = e.target.value;
              setPhone(nextPhone);
              changed();
              if (
                (service || marketing) &&
                phone.replace(/\D/g, "") !== nextPhone.replace(/\D/g, "")
              ) {
                setService(false);
                setMarketing(false);
                setMessage(
                  "Mobile number changed. Select any SMS preferences again for this number.",
                );
              }
            }}
            className="mt-2 block w-full rounded-lg border border-outline-variant/40 bg-ivory p-3"
          />
        </label>
        <p className="text-sm">
          Enter the US mobile number you use. Saving an unchecked preference
          records that you declined that category; it does not opt you in.
        </p>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="service"
            checked={service}
            onChange={(e) => {
              setService(e.target.checked);
              changed();
            }}
            className="mt-1 h-5 w-5 shrink-0"
          />
          <span>{OWNER_SMS_DISCLOSURES.service}</span>
        </label>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="marketing"
            checked={marketing}
            onChange={(e) => {
              setMarketing(e.target.checked);
              changed();
            }}
            className="mt-1 h-5 w-5 shrink-0"
          />
          <span>{OWNER_SMS_DISCLOSURES.marketing}</span>
        </label>
        <label className="hidden" aria-hidden="true">
          Leave blank
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
        <p>
          By saving, I confirm these are my preferences for the number I use.
          Read the{" "}
          <Link className="underline" href={`${OWNER_SMS.path}/privacy`}>
            sender’s Privacy Policy
          </Link>{" "}
          and{" "}
          <Link className="underline" href={`${OWNER_SMS.path}/terms`}>
            SMS Terms
          </Link>
          . MyARI provides the technology and is not the sender of this real
          estate program.
        </p>
        <button
          type="submit"
          className="rounded-full bg-rose-gold-deep px-6 py-3 font-semibold text-white disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save preferences"}
        </button>
      </fieldset>
      <p
        role={saved ? "status" : "alert"}
        aria-live="polite"
        className="mt-4 break-words"
      >
        {message}
      </p>
    </form>
  );
}
