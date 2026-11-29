import "server-only";
import Stripe from "stripe";

/**
 * The Stripe client. Needs STRIPE_SECRET_KEY (use a test-mode key, sk_test_..., until you go live).
 * `stripeConfigured()` lets pages say "payments aren't set up yet" instead of crashing.
 */
export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

let client: Stripe | null = null;
export function getStripe(): Stripe {
  if (client) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  client = new Stripe(key);
  return client;
}
