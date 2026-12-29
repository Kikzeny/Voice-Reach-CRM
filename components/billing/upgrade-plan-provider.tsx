"use client";
import { fetchWithCustomerAcceptance } from "@/lib/legal/acceptance-client";

import { UpgradePlanModal } from "@/components/settings/upgrade-plan-modal";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { type PlanId } from "@/lib/billing/plans";
import { activatePendingTrialIfNeeded } from "@/lib/billing/activate-trial-client";
import {
  clearPendingPlan,
  readPendingPlan,
  pendingCheckoutSession,
  rememberPendingPlan,
} from "@/lib/billing/pending-plan";
import { handleTrialClaimSuccess } from "@/lib/marketing/trial-tracking";
import { DEFAULT_SETTINGS } from "@/lib/settings/defaults";
import { fetchSettings, saveSettingsLocal } from "@/lib/settings/storage";
import type { BillingSettings, UserSettings } from "@/lib/settings/types";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type UpgradePlanContextValue = {
  openUpgrade: () => void;
  startCheckout: (planId: PlanId) => Promise<void>;
  currentPlanId: string;
  billing: BillingSettings;
  internalAccess: boolean;
  lastUpgradedAt: number;
  subscriptionActive: boolean;
};

const UpgradePlanContext = createContext<UpgradePlanContextValue | null>(null);

export function useUpgradePlan() {
  const ctx = useContext(UpgradePlanContext);
  if (!ctx) {
    throw new Error("useUpgradePlan must be used within UpgradePlanProvider");
  }
  return ctx;
}

export function UpgradePlanProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [internalAccess,setInternalAccess]=useState(false);
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(
    null,
  );
  const [lastUpgradedAt, setLastUpgradedAt] = useState(0);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const claimAttempted = useRef(false);
  const trialActivateAttempted = useRef(false);

  const billing = settings?.billing ?? DEFAULT_SETTINGS.billing;
  const subscriptionActive =
    billing.subscriptionStatus === "active" ||
    (billing.subscriptionStatus == null && billing.monthlyPrice > 0);

  const loadSettings = useCallback(async () => {
    try {
      const data = await fetchSettings();
      setInternalAccess(data.effectiveInternalAccess?.enabled===true);
      setSettings(data.settings);
      saveSettingsLocal(data.settings);
      return data.billingVerification?.verified ? data.billingVerification.status : null;
    } catch {
      setInternalAccess(false);
      const local = DEFAULT_SETTINGS;
      setSettings(local);
      return null;
    }
  }, []);

  // A return URL is not a receipt. Only report the status verified by the server.
  const showBillingStatus = useCallback(async () => {
    const status = await loadSettings();
    if (status === "active" || status === "trialing") {
      setLastUpgradedAt(Date.now());
      setToast({
        message: status === "active" ? "Your subscription is active." : "Your trial is active.",
        tone: "success",
      });
    } else {
      setToast({
        message: "We couldn't confirm your subscription. Check Billing before trying again.",
        tone: "error",
      });
    }
    window.setTimeout(() => setToast(null), 8000);
  }, [loadSettings]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Cardless trial after sign-up (if sign-up page did not finish activation)
  useEffect(() => {
    if (!settings) return;
    if (internalAccess) { clearPendingPlan(); return; }
    if (trialActivateAttempted.current || pendingCheckoutSession()) return;
    if (!readPendingPlan()) return;
    if (billing.subscriptionStatus === "trialing" || billing.subscriptionStatus === "active" || billing.subscriptionStatus === "paused") {
      clearPendingPlan();
      return;
    }
    trialActivateAttempted.current = true;
    void (async () => {
      const ok = await activatePendingTrialIfNeeded();
      if (ok) {
        await showBillingStatus();
      } else {
        trialActivateAttempted.current = false;
      }
    })();
  }, [billing.subscriptionStatus, showBillingStatus, settings, internalAccess]);

  // After pay-then-signup: attach Stripe session to this user once
  useEffect(() => {
    if (!settings || internalAccess || claimAttempted.current || typeof window === "undefined") return;
    const sessionId = pendingCheckoutSession();
    if (!sessionId) return;
    claimAttempted.current = true;

    void (async () => {
      try {
        const res = await fetch("/api/billing/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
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
          await showBillingStatus();
        } else {
          throw new Error("Checkout claim unavailable");
        }
      } catch {
        setToast({ message: "We couldn't link your checkout. Check Billing before paying again.", tone: "error" });
      }
    })();
  }, [showBillingStatus, settings, internalAccess]);

  const startCheckout = useCallback(async (planId: PlanId) => {
    if (billing.subscriptionStatus === "paused") {
      setOpen(false);
      router.push("/dashboard/settings?tab=billing");
      return;
    }
    setSaving(true);
    setToast(null);
    setCheckoutError(null);
    rememberPendingPlan(planId);

    const status = billing.subscriptionStatus ?? "none";

    if (status === "trialing" && planId === (billing.planId as PlanId)) {
      try {
        const res = await fetchWithCustomerAcceptance("/api/billing/add-payment-method", { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            (data as { error?: string }).error ?? "Could not open payment setup.",
          );
        }
        const url = (data as { url?: string }).url;
        if (url) window.location.assign(url);
        else throw new Error("Stripe setup URL missing");
      } catch (e) {
        const message = e instanceof Error ? e.message : "Setup failed";
        setCheckoutError(message);
        setToast({ message, tone: "error" });
        window.setTimeout(() => setToast(null), 8000);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (status === "none" || status === "canceled") {
      try {
        const res = await fetchWithCustomerAcceptance("/api/billing/start-trial", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error((data as { error?: string }).error ?? "Could not start trial.");
        }
        clearPendingPlan();
        if ((data as { trialing?: boolean }).trialing && data.planId) {
          handleTrialClaimSuccess({
            planId: data.planId as string,
            planPrice: (data as { planPrice?: number }).planPrice ?? 0,
            trialing: true,
          });
        }
        setOpen(false);
        await showBillingStatus();
      } catch (e) {
        const message = e instanceof Error ? e.message : "Trial start failed";
        setCheckoutError(message);
        setToast({ message, tone: "error" });
        window.setTimeout(() => setToast(null), 8000);
      } finally {
        setSaving(false);
      }
      return;
    }

    try {
      const res = await fetchWithCustomerAcceptance("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string }).error ??
            "Could not start Stripe checkout. Check Stripe keys in Vercel.",
        );
      }
      const url = (data as { url?: string }).url;
      if (url) {
        window.location.assign(url);
        return;
      }
      throw new Error("Stripe checkout URL missing");
    } catch (e) {
      const message = e instanceof Error ? e.message : "Checkout failed";
      clearPendingPlan();
      setCheckoutError(message);
      setToast({ message, tone: "error" });
      window.setTimeout(() => setToast(null), 8000);
    } finally {
      setSaving(false);
    }
  }, [billing.planId, billing.subscriptionStatus, router, showBillingStatus]);

  useEffect(() => {
    if (searchParams.get("upgrade") !== "1") return;
    setOpen(true);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("upgrade");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (checkout === "success") {
      if (!pendingCheckoutSession()) {
        clearPendingPlan();
        void showBillingStatus();
      }
      const next = new URLSearchParams(searchParams.toString());
      next.delete("checkout");
      next.delete("plan");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
    if (checkout === "cancel") {
      clearPendingPlan();
      setToast({
        message: "Checkout canceled - pick a plan to unlock full access.",
        tone: "error",
      });
      setOpen(true);
      window.setTimeout(() => setToast(null), 5000);
      const next = new URLSearchParams(searchParams.toString());
      next.delete("checkout");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [searchParams, pathname, router, showBillingStatus]);

  // Open upgrade modal only when explicitly triggered (e.g. ?upgrade=1 or via Settings)
  // No forced lockouts so you can freely build, demo, and test accounts without Stripe payment

  const openUpgrade = useCallback(() => {
    if (billing.subscriptionStatus === "paused") {
      router.push("/dashboard/settings?tab=billing");
      return;
    }
    void loadSettings();
    setOpen(true);
  }, [billing.subscriptionStatus, loadSettings, router]);

  return (
    <UpgradePlanContext.Provider
      value={{
        openUpgrade,
        startCheckout,
        currentPlanId: billing.planId || "growth",
        billing,
        internalAccess,
        lastUpgradedAt,
        subscriptionActive: true,
      }}
    >
      {children}

      <UpgradePlanModal
        open={open}
        onClose={() => {
          if (!saving) setOpen(false);
        }}
        currentPlanId={billing.planId || "growth"}
        subscriptionActive={true}
        onSelect={() => undefined}
        onCheckout={(planId) => void startCheckout(planId as PlanId)}
        checkoutLoading={saving}
      />

      {saving ? (
        <div
          className="fixed inset-0 z-[190] flex items-center justify-center bg-ink/20 backdrop-blur-[2px]"
          aria-busy="true"
        >
          <div className="flex items-center gap-3 rounded-xl bg-ivory px-6 py-4 shadow-card">
            <Icon name="progress_activity" className="animate-spin text-rose-gold-deep" />
            <span className="text-[14px] text-ink">Redirecting to secure Stripe checkout…</span>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div
          className={cn(
            "fixed bottom-6 right-6 z-[200] flex max-w-sm items-center gap-2 rounded-xl border px-4 py-3 shadow-card",
            toast.tone === "success" ? "border-emerald-muted/30 bg-ivory" : "border-error/30",
          )}
          role="status"
        >
          <Icon
            name={toast.tone === "success" ? "check_circle" : "error"}
            className={toast.tone === "success" ? "text-emerald-muted" : "text-error"}
          />
          <span className="text-[14px] text-ink">{toast.message}</span>
        </div>
      ) : null}
    </UpgradePlanContext.Provider>
  );
}
