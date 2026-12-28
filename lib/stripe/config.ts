import Stripe from "stripe";

export function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function stripePublishableKey() {
  return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "";
}

export function appBaseUrl() {
  return (
    process.env.APP_BASE_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "https://myari.io"
  );
}

export function aiCheckoutReturnOrigin(request: Request) {
  const hostname = process.env.VERCEL_URL;
  if (
    process.env.VERCEL_ENV === "preview" &&
    process.env.MYARI_AI_STRIPE_MODE === "test" &&
    hostname && /^[a-z0-9-]+\.vercel\.app$/i.test(hostname)
  ) {
    const previewOrigin = `https://${hostname.toLowerCase()}`;
    if (new URL(request.url).origin === previewOrigin) return previewOrigin;
  }
  return appBaseUrl();
}

let stripeClient: Stripe | null = null;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  if (!stripeClient) {
    stripeClient = new Stripe(key);
  }
  return stripeClient;
}
