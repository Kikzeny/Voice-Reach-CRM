"use client";

import { readUtmAttribution } from "./utm";
import { isMarketingQaSession } from "./qa";

export type MarketingEvent =
  | "calculator_used"
  | "checklist_used"
  | "practice_started"
  | "practice_completed"
  | "page_view"
  | "cta_click"
  | "start_trial_click"
  | "trial_started"
  | "signup_started"
  | "checkout_started"
  | "demo_video_play"
  | "demo_video_progress"
  | "demo_video_complete"
  | "pricing_billing_toggle"
  | "pricing_plan_select"
  | "contact_form_submit"
  | "brokerage_demo_request";

type EventProps = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

function metaEvent(name: string, props?: EventProps) {
  if (typeof window === "undefined" || !window.fbq) return;
  const map: Record<string, string> = {
    page_view: "PageView",
    brokerage_demo_request: "Lead",
    contact_form_submit: "Contact",
    trial_started: "StartTrial",
    checkout_started: "InitiateCheckout",
    demo_video_play: "ViewContent",
  };
  const event = map[name];
  window.fbq(event ? "track" : "trackCustom", event ?? name, props ?? {});
}

function gaEvent(name: string, props?: EventProps) {
  if (typeof window === "undefined" || !window.gtag) return;
  window.gtag("event", name, props ?? {});
}

/** Unified marketing event - Meta Pixel + GA4 when configured */
export function trackMarketingEvent(name: MarketingEvent, props: EventProps = {}) {
  if (typeof window === "undefined") return;
  if (isMarketingQaSession()) return;
  const utm = readUtmAttribution();
  const payload = { ...utm, ...props, event: name };

  metaEvent(name, payload);
  gaEvent(name, payload);

  if (process.env.NODE_ENV === "development") {
    console.debug("[marketing]", name, payload);
  }
}
