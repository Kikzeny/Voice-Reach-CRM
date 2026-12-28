import { hasInternalAccess, internalPaidActivityIssue } from "./internal/service";
import { readSubscriptionStatus } from "./read-subscription";
import { subscriptionMayUseMessaging } from "@/lib/messaging/managed-policy";
import { effectiveContactAllowance } from "@/lib/contacts/allowance";
import { verifiedUsageCount } from "./usage-count";
import {
  overageRatesForPlan,
  planById,
  type PlanId,
  type PlanOption,
} from "@/lib/billing/plans";
import { loadSavedSettings } from "@/lib/billing/settings-store";
import { FOUNDING_100 } from "@/lib/marketing/founding";
import { DEFAULT_SETTINGS } from "@/lib/settings/defaults";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type PlanUsage = {
  plan: PlanOption;
  planId: PlanId;
  contactsUsed: number;
  contactsLimit: number | null;
  smsUsed: number;
  smsIncluded: number;
  rvmUsed: number;
  rvmIncluded: number;
  emailUsed: number;
  emailIncluded: number;
  /** Estimated Starter PAYG charges for SMS+RVM this month (cents) */
  paygEstimatedCents: number;
  paygSmsCents: number;
  paygRvmCents: number;
  periodStart: string;
};

function startOfMonthIso() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export async function resolveOwnerPlan(ownerId: string): Promise<PlanOption> {
  const saved = await loadSavedSettings(ownerId);
  const planId = (saved?.billing.planId ?? DEFAULT_SETTINGS.billing.planId) as PlanId;
  return planById(planId) ?? planById("starter")!;
}

/** Free trial or unpaid accounts - apply hard SMS/RVM/email caps. */
export async function isTrialUsagePeriod(ownerId: string): Promise<boolean> {
  if(await hasInternalAccess(ownerId))return false;
  const current = await readSubscriptionStatus(ownerId);
  return !current.verified || current.status !== "active";
}

async function countChannelSends(ownerId: string, channel: "sms" | "email" | "voicemail") {
  const since = startOfMonthIso();
  const { count, error } = await supabaseAdmin
    .from("engagement_events")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .eq("channel", channel)
    .in("event_type", ["delivered", "sent", "queued"])
    .gte("occurred_at", since);

  return verifiedUsageCount(count, error);
}

export async function getPlanUsage(ownerId: string): Promise<PlanUsage> {
  const plan = await resolveOwnerPlan(ownerId);
  const [{ count: contactsUsed, error: contactsError }, smsUsed, emailUsed, rvmUsed] = await Promise.all([
    supabaseAdmin
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId),
    countChannelSends(ownerId, "sms"),
    countChannelSends(ownerId, "email"),
    countChannelSends(ownerId, "voicemail"),
  ]);

  if(contactsError||contactsUsed===null||!Number.isSafeInteger(contactsUsed)||contactsUsed<0)throw Error("Contact totals could not be verified. Please retry before adding contacts.");
  const overage = overageRatesForPlan(plan.id);
  const paygSmsCents =
    plan.smsIncluded <= 0
      ? Math.round(smsUsed * overage.sms * 100)
      : smsUsed > plan.smsIncluded
        ? Math.round((smsUsed - plan.smsIncluded) * overage.sms * 100)
        : 0;
  const paygRvmCents =
    plan.rvmIncluded <= 0
      ? Math.round(rvmUsed * overage.rvm * 100)
      : rvmUsed > plan.rvmIncluded
        ? Math.round((rvmUsed - plan.rvmIncluded) * overage.rvm * 100)
        : 0;

  return {
    plan,
    planId: plan.id,
    contactsUsed,
    contactsLimit: await effectiveContactAllowance(ownerId, plan.contactLimit),
    smsUsed,
    smsIncluded: plan.smsIncluded,
    rvmUsed,
    rvmIncluded: plan.rvmIncluded,
    emailUsed,
    emailIncluded: plan.emailIncluded,
    paygSmsCents,
    paygRvmCents,
    paygEstimatedCents: paygSmsCents + paygRvmCents,
    periodStart: startOfMonthIso(),
  };
}

/** Block adding contacts over the plan ceiling. */
export async function assertCanAddContacts(ownerId: string, adding = 1) {
  const usage = await getPlanUsage(ownerId);
  if (usage.contactsLimit == null) return { ok: true as const, usage };
  if (usage.contactsUsed + adding > usage.contactsLimit) {
    return {
      ok: false as const,
      usage,
      error: `Your workspace allows up to ${usage.contactsLimit.toLocaleString()} contacts. You have ${usage.contactsUsed.toLocaleString()}. Review your contact allowance before adding more.`,
      code: "plan_contact_limit",
    };
  }
  return { ok: true as const, usage };
}

/**
 * Gate live SMS / RVM against included monthly allotment.
 * Starter is pay-as-you-go ($0.03 SMS / $0.10 RVM) → allowed (included = 0).
 * Growth/Pro: block when included allotment is exhausted (upgrade or wait for next month).
 */
export async function assertCanSendChannel(
  ownerId: string,
  channel: "sms" | "email" | "voicemail",
) {
  const usage = await getPlanUsage(ownerId);
  const plan = usage.plan;
  if(process.env.INTERNAL_ACCOUNT_PAID_EXECUTION_ENABLED==="true"&&await hasInternalAccess(ownerId))return {ok:true as const,usage,internalBudgetBoundaryRequired:true};
  const internalIssue=await internalPaidActivityIssue(ownerId);
  if(internalIssue)return {ok:false as const,usage,error:internalIssue,code:"internal_provider_disabled"};
  const current = await readSubscriptionStatus(ownerId);
  if (!subscriptionMayUseMessaging(current)) {
    return { ok: false as const, usage, error: "An active subscription or trial is required to send.", code: "subscription_inactive" };
  }
  const onTrial = current.status === "trialing";
  const caps = FOUNDING_100.trialUsageCaps;

  if (onTrial && channel === "sms" && usage.smsUsed >= caps.sms) {
    return {
      ok: false as const,
      usage,
      error: `Free trial includes ${caps.sms} SMS total. Upgrade or wait until your trial converts to send more.`,
      code: "trial_sms_limit",
    };
  }

  if (onTrial && channel === "voicemail" && usage.rvmUsed >= caps.rvm) {
    return {
      ok: false as const,
      usage,
      error: `Free trial includes ${caps.rvm} ringless voicemails total. Upgrade or wait until your trial converts to send more.`,
      code: "trial_rvm_limit",
    };
  }

  if (onTrial && channel === "email" && usage.emailUsed >= caps.email) {
    return {
      ok: false as const,
      usage,
      error: `Free trial includes ${caps.email} emails total. Upgrade or wait until your trial converts to send more.`,
      code: "trial_email_limit",
    };
  }

  if (channel === "sms") {
    if (plan.smsIncluded <= 0) return { ok: true as const, usage, payAsYouGo: true };
    if (usage.smsUsed >= plan.smsIncluded) {
      return {
        ok: false as const,
        usage,
        error: `${plan.name} includes ${plan.smsIncluded.toLocaleString()} SMS/mo. You've used ${usage.smsUsed.toLocaleString()}. Upgrade or wait until next month.`,
        code: "plan_sms_limit",
      };
    }
  }

  if (channel === "voicemail") {
    if (plan.rvmIncluded <= 0) return { ok: true as const, usage, payAsYouGo: true };
    if (usage.rvmUsed >= plan.rvmIncluded) {
      return {
        ok: false as const,
        usage,
        error: `${plan.name} includes ${plan.rvmIncluded.toLocaleString()} ringless drops/mo. You've used ${usage.rvmUsed.toLocaleString()}. Upgrade or wait until next month.`,
        code: "plan_rvm_limit",
      };
    }
  }

  if (channel === "email") {
    if (plan.emailIncluded <= 0) return { ok: true as const, usage };
    if (usage.emailUsed >= plan.emailIncluded) {
      return {
        ok: false as const,
        usage,
        error: `${plan.name} includes ${plan.emailIncluded.toLocaleString()} emails/mo. You've used ${usage.emailUsed.toLocaleString()}. Upgrade for higher limits.`,
        code: "plan_email_limit",
      };
    }
  }

  return { ok: true as const, usage };
}
