import { checkCustomerAcceptance } from "@/lib/legal/acceptance-receipts";
import { apiError, apiOk, withApiHandler } from "@/lib/api-response";
import { requireUserId } from "@/lib/auth";
import { loadStripeCustomerId } from "@/lib/billing/settings-store";
import { appBaseUrl, getStripe, isStripeConfigured } from "@/lib/stripe/config";
import { stripeMessage } from "@/lib/billing/stripe-checkout";

/**
 * Stripe Customer Portal - update payment method, view invoices, cancel subscription.
 * Configure portal in Stripe Dashboard → Settings → Billing → Customer portal.
 */
export const POST = withApiHandler(async (request) => {
  if (!isStripeConfigured()) {
    return apiError("Stripe is not configured.", { status: 503, code: "stripe_not_configured" });
  }

  const ownerId = await requireUserId();
  const customerId = await loadStripeCustomerId(ownerId);
  if (!customerId) {
    return apiError(
      "No billing profile yet. Start your free trial from Settings, then you can add a card or manage billing here.",
      { status: 400, code: "no_stripe_customer" },
    );
  }

  const stripe = getStripe();
  const base = appBaseUrl();
  const cancelOnly = new URL(request.url).searchParams.get("mode") === "cancel";

  try {
    const customer = await stripe.customers.retrieve(customerId);
    if (customer.deleted || (customer.metadata.ownerId && customer.metadata.ownerId !== ownerId))
      return apiError("Billing customer ownership could not be verified.", { status: 409 });
    const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
    if (subscriptions.has_more)
      return apiError("Billing history could not be verified. Contact support for help.", { status: 409 });
    const current = subscriptions.data.filter((sub) => !["canceled", "incomplete_expired"].includes(sub.status));
    const trial = current.some((sub) => ["trialing", "paused", "incomplete"].includes(sub.status));
    if (cancelOnly && current.length !== 1)
      return apiError("Cancellation needs subscription review. Contact support; no acceptance is required to cancel.", { status: 409 });
    if (!cancelOnly && trial) {
      const acceptanceIssue = await checkCustomerAcceptance(ownerId, "paid", request);
      if (acceptanceIssue) return acceptanceIssue;
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${base}/dashboard/settings?tab=billing`,
      ...(cancelOnly ? { flow_data: {
        type: "subscription_cancel" as const,
        subscription_cancel: { subscription: current[0]!.id },
        after_completion: { type: "redirect" as const, redirect: { return_url: `${base}/dashboard/settings?tab=billing` } },
      } } : {}),
    });
    if (!session.url) {
      return apiError("Stripe did not return a portal URL.", { status: 500 });
    }
    return apiOk({ url: session.url });
  } catch (err) {
    return apiError(stripeMessage(err), { status: 500, code: "stripe_portal_failed" });
  }
});
