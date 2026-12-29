"use client";

import { useId } from "react";
import { ACKNOWLEDGMENT_SEGMENTS } from "@/lib/legal/customer-disclosure-v1";

export function CustomerAcknowledgmentText() {
  return (
    <>
      {ACKNOWLEDGMENT_SEGMENTS.map((part, index) =>
        "href" in part ? (
          <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="text-rose-gold-deep underline">
            {part.text}
          </a>
        ) : <span key={index}>{part.text}</span>
      )}
    </>
  );
}

/** Controlled, unchecked-by-default UI. Parent must initialize checked=false
 * per activation attempt. This control alone does NOT create legal acceptance.
 * Server-side authorization and durable versioned acceptance receipt are mandatory.
 */
export function CustomerTermsCheckbox({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const controlId = useId();
  const textId = useId();
  return (
    <div className="rounded-xl border border-outline-variant/30 bg-ivory p-4 text-[14px] leading-relaxed text-ink">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          id={controlId}
          required
          checked={checked}
          onChange={(event) => onChange(event.currentTarget.checked)}
          disabled={disabled}
          aria-describedby={textId}
          className="mt-1 h-5 w-5 shrink-0"
        />
        <div>
          <label htmlFor={controlId} className="font-semibold">Accept customer terms and conditions</label>
          <p id={textId} className="mt-1"><CustomerAcknowledgmentText /></p>
        </div>
      </div>
    </div>
  );
}
