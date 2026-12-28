import { normalizeBillingPeriod, type BillingPeriod } from "./billing-period";
import { planById, type PlanId } from "@/lib/billing/plans";

const STORAGE_KEY = "ari_pending_plan";
const PERIOD_KEY = "ari_pending_billing_period";

type Selection = { planId: PlanId; billingPeriod: BillingPeriod };
const FALLBACK_KEY = "ari_pending_selection";
let inPage: Selection | null = null;

export function rememberPendingPlan(
  planId: string | null | undefined,
  billingPeriod: BillingPeriod = "monthly",
) {
  if (typeof window === "undefined") return;
  const plan = planId && planById(planId);
  if (!plan || plan.contactSales) return clearPendingPlan();
  clearPendingPlan();
  const selected = { planId: plan.id, billingPeriod };
  try {
    // Publish the plan only after its billing period has been stored.
    window.localStorage.setItem(PERIOD_KEY, billingPeriod);
    window.localStorage.setItem(STORAGE_KEY, plan.id);
  } catch {
    inPage = selected;
    try {
      window.sessionStorage.setItem(FALLBACK_KEY, JSON.stringify(selected));
    } catch {
      // Same-page signup can still use the selection.
    }
  }
}

function readSelection(): Selection | null {
  if (typeof window === "undefined") return null;
  if (inPage) return inPage;
  try {
    const raw = window.sessionStorage.getItem(FALLBACK_KEY);
    if (raw) {
      const value = JSON.parse(raw);
      const plan = planById(value?.planId);
      if (plan && !plan.contactSales && ["monthly", "yearly"].includes(value.billingPeriod)) {
        return { planId: plan.id, billingPeriod: value.billingPeriod };
      }
    }
  } catch {
    // Browser settings may block session storage independently.
  }
  try {
    const plan = planById(window.localStorage.getItem(STORAGE_KEY) ?? "");
    if (!plan || plan.contactSales) return null;
    return { planId: plan.id, billingPeriod: normalizeBillingPeriod(window.localStorage.getItem(PERIOD_KEY)) };
  } catch {
    return null;
  }
}

export function readPendingPlan(): PlanId | null {
  return readSelection()?.planId ?? null;
}

export function readPendingBillingPeriod(): BillingPeriod {
  return readSelection()?.billingPeriod ?? "monthly";
}

export function clearPendingPlan() {
  if (typeof window === "undefined") return;
  inPage = null;
  try {
    window.sessionStorage.removeItem(FALLBACK_KEY);
  } catch { /* Storage is optional. */ }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(PERIOD_KEY);
  } catch { /* Storage is optional. */ }
}

// A checkout callback can lose its query string during authentication.
// Let the paid claim finish before considering a separate cardless trial.
export function pendingCheckoutSession(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem("ari_checkout_session_id");
  } catch {
    return null;
  }
}
