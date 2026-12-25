"use client";

import { SignUp, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import {
  activatePendingTrialIfNeeded,
  stashPlanFromQuery,
} from "@/lib/billing/activate-trial-client";
import { clearPendingPlan, pendingCheckoutSession } from "@/lib/billing/pending-plan";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { AUTH_AFTER_URL } from "@/lib/clerk-env";
import { FOUNDING_100 } from "@/lib/marketing/founding";
import { handleTrialClaimSuccess } from "@/lib/marketing/trial-tracking";
import { trackMarketingEvent } from "@/lib/marketing/track";
import { readUtmAttribution } from "@/lib/marketing/utm";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

export function ClerkSignUp() {
  const { isLoaded, isSignedIn } = useAuth();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const planParam = searchParams.get("plan");
  const billingParam = searchParams.get("billing");
  const signupStarted = useRef(false);
  const attributionSent = useRef(false);
  const trialActivated = useRef(false);

  useEffect(() => {
    stashPlanFromQuery(planParam, billingParam);
  }, [planParam, billingParam]);

  // After new sign-up: attach paid session if present
  useEffect(() => {
    if (typeof window === "undefined") return;
    let id = sessionId;
    try {
      if (id) window.sessionStorage.setItem("ari_checkout_session_id", id);
      else id = pendingCheckoutSession();
    } catch {
      // A checkout ID in the current URL remains usable in private browsing.
    }
    if (!id || !isSignedIn) return;

    void (async () => {
      try {
        const res = await fetch("/api/billing/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: id }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            planId?: string;
            planPrice?: number;
            trialing?: boolean;
          };
          try { window.sessionStorage.removeItem("ari_checkout_session_id"); } catch { /* optional cache */ }
          clearPendingPlan();
          if (data.planId && data.trialing) {
            handleTrialClaimSuccess({
              planId: data.planId,
              planPrice: data.planPrice ?? 0,
              trialing: true,
            });
          }
        }
      } catch {
        /* optional */
      }
    })();
  }, [sessionId, isSignedIn]);

  // Cardless trial: start Stripe subscription after account exists (legacy checkout sessions still use claim above)
  useEffect(() => {
    if (!isSignedIn || sessionId || pendingCheckoutSession() || trialActivated.current) return;
    void (async () => {
      const ok = await activatePendingTrialIfNeeded();
      if (ok) trialActivated.current = true;
    })();
  }, [sessionId, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn || attributionSent.current) return;
    attributionSent.current = true;
    const utm = readUtmAttribution();
    void fetch("/api/marketing/attribution", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(utm),
    }).catch(() => undefined);
  }, [isSignedIn]);

  if (!isLoaded) {
    return (
      <div className="w-full rounded-[24px] border border-outline-variant/15 bg-ivory px-6 py-10 text-center shadow-card">
        <p className="text-[15px] text-slate-text">Loading...</p>
      </div>
    );
  }

  if (isSignedIn) {
    return (
      <div className="w-full rounded-[24px] border border-outline-variant/15 bg-ivory px-6 py-10 text-center shadow-card">
        <p className="text-[15px] text-slate-text">
          You&apos;re already signed in. Redirecting…
        </p>
        <Link
          href={AUTH_AFTER_URL}
          className="mt-4 inline-block text-[14px] font-medium text-rose-gold-deep hover:underline"
        >
          Go to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div
      className="auth-credential-card"
      onInputCapture={() => {
        if (signupStarted.current) return;
        signupStarted.current = true;
        trackMarketingEvent("signup_started", { flow: "clerk" });
      }}
    >
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-taupe">
          {FOUNDING_100.name} · {FOUNDING_100.trialDays}-day free trial
        </p>
        <h2 className="mt-2 font-serif text-[28px] font-semibold text-ink">
          Create your account
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-text">
          Complete the fields below — no credit card. Your{" "}
          {FOUNDING_100.trialDays}-day trial starts when you finish signup.
          We&apos;ll reach out within 24 hours for white-glove setup.
        </p>
      </div>

      <SignUp
        path="/sign-up"
        routing="path"
        signInUrl="/sign-in"
        fallbackRedirectUrl={AUTH_AFTER_URL}
        forceRedirectUrl={AUTH_AFTER_URL}
        appearance={clerkAppearance}
      />

      <p className="mt-6 text-center text-[14px] text-slate-text">
        Already have an account?{" "}
        <Link
          className="font-semibold text-rose-gold-deep hover:underline"
          href="/sign-in"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
