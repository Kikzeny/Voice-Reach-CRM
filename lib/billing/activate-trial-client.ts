import { fetchWithCustomerAcceptance } from "@/lib/legal/acceptance-client";
import {
  clearPendingPlan,
  readPendingPlan,
  readPendingBillingPeriod,
  rememberPendingPlan,
} from "@/lib/billing/pending-plan";
import { planById, type PlanId } from "@/lib/billing/plans";
import { handleTrialClaimSuccess } from "@/lib/marketing/trial-tracking";

export async function activatePendingTrialIfNeeded(): Promise<boolean> {
  const pending = readPendingPlan();
  if (!pending) return false;

  const billingPeriod = readPendingBillingPeriod();
  let data: { planId?: string; planPrice?: number; trialing?: boolean };
  try {
    const res = await fetchWithCustomerAcceptance("/api/billing/start-trial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: pending, billingPeriod }),
    });
    if (!res.ok) return false;
    data = await res.json();
  } catch {
    // The server may have accepted the request. Never retry automatically here.
    return false;
  }
  if (!data?.planId || !planById(data.planId)) return false;

  // A later choice in this browser must survive an earlier response.
  if (readPendingPlan() === pending && readPendingBillingPeriod() === billingPeriod) {
    clearPendingPlan();
  }

  if (data.planId && data.trialing) {
    handleTrialClaimSuccess({
      planId: data.planId,
      planPrice: data.planPrice ?? 0,
      trialing: true,
    });
  }

  return true;
}

export function stashPlanFromQuery(
  planId: string | null | undefined,
  period?: string | null,
) {
  if (!planId || !planById(planId)) return;
  rememberPendingPlan(
    planId as PlanId,
    period === "yearly" ? "yearly" : "monthly",
  );
}
