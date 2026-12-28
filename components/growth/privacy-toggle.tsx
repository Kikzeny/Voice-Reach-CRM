"use client";
import { useFinancialPrivacy } from "@/lib/hooks/use-financial-privacy";
export function FinancialPrivacyToggle() {
  const [hidden, setHidden] = useFinancialPrivacy();
  return (
    <button
      type="button"
      className="growth-privacy-toggle"
      aria-pressed={hidden}
      onClick={() => setHidden((v) => !v)}
      title="Temporarily conceal financial amounts on supported workspace views. This does not change exports or access permissions."
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {hidden && <path d="m3 3 18 18" />}
      </svg>
      <span>
        {hidden ? "Show financial figures" : "Hide financial figures"}
      </span>
    </button>
  );
}
