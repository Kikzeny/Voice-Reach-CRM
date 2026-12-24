"use client";
import { useState } from "react";

export function ServiceOptIn({
  name,
  number,
  privacy,
  terms,
  pending = false,
  keyword,
}: {
  name: string;
  number: string;
  privacy: string;
  terms: string;
  pending?: boolean;
  keyword: string;
}) {
  const [agreed, setAgreed] = useState(false);
  return (
    <main className="mx-auto max-w-xl space-y-5 px-5 py-12 text-ink">
      <p className="text-sm font-semibold text-rose-gold-deep">{name}</p>
      <h1 className="font-serif text-3xl">Get service updates by text</h1>
      <p>
        For existing customers. Use the mobile number you shared with {name}.
      </p>
      <label className="flex items-start gap-3 rounded-2xl border p-5">
        <input
          disabled={pending}
          type="checkbox"
          className="mt-1 size-5 shrink-0"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
        />
        I agree to recurring customer service texts from {name} at the number I
        text from. No promotions. Frequency varies. Message and data rates may
        apply. Consent is optional and is not a condition of purchase.
      </label>
      <p>
        Text STOP to opt out or HELP for help. To renew an existing service
        subscription after STOP, text START or UNSTOP to {number}.
      </p>
      <p>
        <a className="underline" href={privacy}>
          Privacy policy
        </a>{" "}
        ·{" "}
        <a className="underline" href={terms}>
          Terms
        </a>
      </p>
      {pending ? (
        <p role="status">
          Registration is under review. Sign-up will open when this sender is
          verified.
        </p>
      ) : agreed ? (
        <div className="space-y-3" role="status">
          <a
            className="inline-block rounded-full bg-rose-gold-deep px-5 py-3 text-white"
            href={`sms:${number}?body=${encodeURIComponent(keyword)}`}
          >
            Open text message
          </a>
          <p>
            Send <strong>{keyword}</strong> to {number} from your phone to
            confirm. Other contact restrictions still apply.
          </p>
        </div>
      ) : (
        <p>
          Check the box to see how to confirm by phone. This page never sends a
          text.
        </p>
      )}
    </main>
  );
}
