import { choiceFromPrice } from "@/lib/billing/ai/choices";
import {
  checkoutIsEligible,
  subscriptionStatus,
} from "@/lib/billing/verification";
import { apiOk, withApiHandler } from "@/lib/api-response";
import { billingFromPlan } from "@/lib/billing/settings-store";
import { DEFAULT_SETTINGS } from "@/lib/settings/defaults";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { PlanId } from "@/lib/billing/plans";
import { getStripe, isStripeConfigured } from "@/lib/stripe/config";
import { NextResponse } from "next/server";
import type Stripe from "stripe";

export const runtime = "nodejs";

function planFromMetadata(
  meta: Stripe.Metadata | null | undefined,
): PlanId | null {
  const id = meta?.planId;
  if (id === "starter" || id === "growth" || id === "pro") return id;
  return null;
}

async function handleCheckoutCompleted(event: Stripe.Event, session: Stripe.Checkout.Session) {
  const stripe = getStripe();
  const expanded = await stripe.checkout.sessions.retrieve(session.id, {
    expand: ["subscription"],
  });
  if (!checkoutIsEligible(expanded)) return;
  const ownerId = expanded.client_reference_id || expanded.metadata?.ownerId;
  if (!ownerId) return; // Public, unclaimed checkouts are handled by the authenticated claim route.
  const sub = expanded.subscription as Stripe.Subscription;
  if (sub.metadata?.ownerId !== ownerId) throw Error("Checkout owner mismatch");
  const customerId = typeof expanded.customer === "string" ? expanded.customer : expanded.customer?.id;
  const subCustomerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  if (!customerId || customerId !== subCustomerId) throw Error("Checkout customer mismatch");
  await handleSubscriptionChange(event, sub);
}

async function handleSubscriptionChange(event: Stripe.Event, subscription: Stripe.Subscription) {
  const ownerId = subscription.metadata?.ownerId;
  if (!ownerId || !planFromMetadata(subscription.metadata)) return;
  const stripe = getStripe();
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted || customer.metadata.ownerId !== ownerId)
    throw Error("Subscription customer ownership cannot be verified");
  // Reconcile the current customer subscription, not a delayed cancellation of an older plan.
  const listed = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
  if (listed.has_more) throw Error("Incomplete subscription history");
  const current = listed.data.filter(s => ["active", "trialing"].includes(s.status));
  const candidates = current.length > 0 ? current : listed.data.filter(s => s.status === "paused");
  if (candidates.length > 1 || candidates.some(s => s.metadata.ownerId !== ownerId))
    throw Error("Ambiguous subscription ownership");
  const authoritative = candidates[0] ?? subscription;
  const choice =
    authoritative.items.data.length === 1 && authoritative.items.data[0].quantity === 1
      ? choiceFromPrice(authoritative.items.data[0].price)
      : null;
  // Exact provider price takes precedence over stale plan metadata after a portal change.
  // Retain legacy metadata-based display for existing non-monthly subscriptions.
  const planId = choice?.planId ?? planFromMetadata(authoritative.metadata);
  if (!planId) throw Error("Subscription plan cannot be verified");
  const billing = {
    ...billingFromPlan(planId, 0, subscriptionStatus(authoritative.status)),
    ...(choice ? { monthlyPrice: choice.monthly, planName: choice.name } : {}),
  };
  const result = await supabaseAdmin.rpc("apply_stripe_billing_event", {
    p_event_id: event.id, p_event_type: event.type, p_event_created: event.created,
    p_owner: ownerId, p_customer: customerId, p_billing: billing, p_defaults: DEFAULT_SETTINGS,
  });
  if (result.error || !["applied", "duplicate", "stale"].includes(result.data))
    throw Error("Stripe billing event could not be committed");
}

export async function POST(request: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Stripe not configured" },
      { status: 503 },
    );
  }

  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "STRIPE_WEBHOOK_SECRET missing" },
      { status: 503 },
    );
  }

  const stripe = getStripe();
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature" },
      { status: 400 },
    );
  }

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(
          event, event.data.object as Stripe.Checkout.Session,
        );
        break;
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await handleSubscriptionChange(
          event, await stripe.subscriptions.retrieve(
            (event.data.object as Stripe.Subscription).id,
          ),
        );
        break;
      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const reference = invoice.parent?.subscription_details?.subscription;
        if (reference)
          await handleSubscriptionChange(
            event, await stripe.subscriptions.retrieve(
              typeof reference === "string" ? reference : reference.id,
            ),
          );
        break;
      }
      default:
        break;
    }
  } catch {
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

export const GET = withApiHandler(async () =>
  apiOk({
    message: "Stripe webhook endpoint. POST signed events from Stripe.",
  }),
);
