import { getStripe, isStripeConfigured } from "@/lib/stripe/config";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { subscriptionStatus } from "./verification";
/** Read only. Does not alter entitlements, create charges or change subscriptions. */
export async function readSubscriptionStatus(owner: string): Promise<{
  verified: boolean;
  status: ReturnType<typeof subscriptionStatus> | "none";
  checkedAt?: string;
  billingPeriod?: "monthly" | "yearly";
  billedAmount?: number;
  /** Provider-authoritative trial deadline; never inferred from signup or browser settings. */
  trialEndsAt?: string;
}> {
  if (!isStripeConfigured()) return { verified: false, status: "none" };
  try {
    const mapped = await supabaseAdmin
      .from("audit_logs")
      .select("metadata")
      .eq("owner_id", owner)
      .eq("entity_type", "billing")
      .eq("action", "STRIPE_CUSTOMER")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (mapped.error) return { verified: false, status: "none" };
    const customerId =
      typeof mapped.data?.metadata?.customerId === "string"
        ? mapped.data.metadata.customerId
        : null;
    if (!customerId)
      return {
        verified: true,
        status: "none",
        checkedAt: new Date().toISOString(),
      };
    const stripe = getStripe(),
      customer = await stripe.customers.retrieve(
        customerId,
        {},
        { timeout: 5000, maxNetworkRetries: 0 },
      );
    if (customer.deleted || customer.metadata.ownerId !== owner)
      return { verified: false, status: "none" };
    const subscriptions = await stripe.subscriptions.list(
      { customer: customerId, status: "all", limit: 100 },
      { timeout: 5000, maxNetworkRetries: 0 },
    );
    if (subscriptions.has_more) return { verified: false, status: "none" };
    const active = subscriptions.data.find(
      (s) => s.status === "active" || s.status === "trialing",
    );
    const current = active ?? subscriptions.data.find((s) => s.status === "paused");
    const item = active?.items?.data?.[0],
      price = item?.price;
    const billingPeriod =
      price?.recurring?.interval_count === 1
        ? price.recurring.interval === "year"
          ? "yearly"
          : price.recurring.interval === "month"
            ? "monthly"
            : undefined
        : undefined;
    const billedAmount =
      price?.currency === "usd" &&
      price.unit_amount !== null &&
      price.unit_amount !== undefined
        ? (price.unit_amount * (item?.quantity ?? 1)) / 100
        : undefined;
    return {
      verified: true,
      ...(active?.status === "trialing" && Number.isSafeInteger(active.trial_end) && active.trial_end! > 0
        ? { trialEndsAt: new Date(active.trial_end! * 1000).toISOString() } : {}),
      ...(billingPeriod && billedAmount !== undefined
        ? { billingPeriod, billedAmount }
        : {}),
      status: current
        ? subscriptionStatus(current.status)
        : subscriptions.data.length
          ? "canceled"
          : "none",
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return { verified: false, status: "none" };
  }
}
