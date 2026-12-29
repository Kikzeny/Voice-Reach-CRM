import type { PlanId } from "./plans";

/** Public plan capability definitions - keep aligned with pricing page and in-app limits. */
export const PLAN_ENTITLEMENTS: Record<
  PlanId,
  {
    campaigns: string;
    sms: string;
    rvm: string;
    email: string;
    automation: string;
    scoring?: string;
  }
> = {
  starter: {
    campaigns:
      "CRM, pipeline, and tasks. Individual SMS/RVM sends on pay-as-you-go - not included multi-step campaign allotments.",
    sms: "Pay-as-you-go SMS ($0.03 each). Manual sends and one-off texts from the contact record.",
    rvm: "Pay-as-you-go ringless voicemail ($0.10 each). Manual or single-step drops.",
    email:
      "Up to 1,000 emails per month included. Suitable for individual and bulk sends from the CRM.",
    automation:
      "Calendar, tasks, and pipeline reminders. Multi-step drip campaigns and reactivation workflows start on Growth.",
  },
  growth: {
    campaigns:
      "Build multi-step SMS, email, and ringless voicemail sequences and draft newsletters. Sending requires provider setup, available usage and consent.",
    sms: "750 SMS included per month. Sending pauses at the limit; upgrade or wait until next month.",
    rvm: "250 ringless voicemail drops included per month. Sending pauses at the limit; upgrade or wait until next month.",
    email: "1,000 emails included per month for sequences and updates.",
    automation:
      "Multi-step drips, lead reactivation workflows, and scheduled campaign sequences across SMS, email, and RVM.",
  },
  pro: {
    campaigns:
      "Growth campaign tools with higher included messaging volume where providers are configured.",
    sms: "2,000 SMS included per month. Sending pauses at the limit; upgrade or wait until next month.",
    rvm: "1,000 ringless voicemail drops included per month. Sending pauses at the limit; upgrade or wait until next month.",
    email: "5,000 emails included per month.",
    automation:
      "Multi-step campaigns and supported contact-event rules. Pipeline-stage and milestone triggers are in development.",
    scoring:
      "Engagement scoring surfaces contacts with recent replies, opens, or activity so you know who to call next.",
  },
  team: {
    campaigns:
      "Contact us about custom messaging volume. Shared workspace access is in development.",
    sms: "Custom SMS volume by quote.",
    rvm: "Custom ringless voicemail volume by quote.",
    email: "10,000+ emails included (custom volume available).",
    automation:
      "Shared rules and admin reporting depend on shared workspace access.",
    scoring: "Contact us about reporting needs for your team.",
  },
};

export const ENGAGEMENT_SCORING_DEFINITION =
  "Engagement scoring highlights contacts with recent replies, message activity, or pipeline movement - helping you prioritize personal follow-up. Available on Pro and Team.";
