import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { applyStripeSubscription } from "@/lib/billing";

// Stripe calls this when a subscription is created, changes, fails to renew or ends. It is the source
// of truth for who has paid. Set STRIPE_WEBHOOK_SECRET to the endpoint's signing secret (whsec_...).
// Public route (see middleware.ts): the signature is what proves the call is from Stripe.
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) return NextResponse.json({ error: "Not configured" }, { status: 400 });

  const body = await req.text(); // the raw body - the signature is computed over exactly these bytes
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const id = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      if (id) await applyStripeSubscription(await stripe.subscriptions.retrieve(id));
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await applyStripeSubscription(event.data.object as Stripe.Subscription);
      break;
    default:
      break; // everything else is of no interest
  }
  return NextResponse.json({ received: true });
}
