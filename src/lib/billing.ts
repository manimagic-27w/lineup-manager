import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { db } from "./db";
import { clubSubscriptions } from "./db/schema";
import { getAppUrl } from "./app-url";
import { getStripe } from "./stripe";
import {
  PLANS,
  TRIAL_DAYS,
  accessFor,
  isPaidPlan,
  mapStripeStatus,
  unusedRefundCents,
  type Access,
  type BillingPlan,
  type PaidPlan,
  type SubLike,
  type SubStatus,
} from "./billing-plan";

/** The subscription row for a club / individual account, or null for a club that predates billing. */
export const getSubscription = cache(async (orgId: string) => {
  const [row] = await db.select().from(clubSubscriptions).where(eq(clubSubscriptions.orgId, orgId)).limit(1);
  return row ?? null;
});

export function toSubLike(row: NonNullable<Awaited<ReturnType<typeof getSubscription>>>): SubLike {
  return {
    plan: row.plan as BillingPlan,
    status: row.status as SubStatus,
    trialEndsAt: row.trialEndsAt,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    lapsedAt: row.lapsedAt,
  };
}

/** Full / read-only / locked for this account right now. */
export async function getOrgAccess(orgId: string): Promise<Access> {
  const row = await getSubscription(orgId);
  return accessFor(row ? toSubLike(row) : null);
}

const sec = (n: number | null | undefined) => (typeof n === "number" ? new Date(n * 1000) : null);

/**
 * Copies a Stripe subscription onto our row. Finds the account by the orgId we put in the
 * subscription's metadata at checkout (falling back to the Stripe customer id). Safe to run any
 * number of times - webhooks can arrive twice or out of order.
 */
export async function applyStripeSubscription(sub: Stripe.Subscription): Promise<void> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let orgId: string | null = sub.metadata?.orgId || null;
  if (!orgId) {
    const [byCustomer] = await db
      .select({ orgId: clubSubscriptions.orgId })
      .from(clubSubscriptions)
      .where(eq(clubSubscriptions.stripeCustomerId, customerId))
      .limit(1);
    orgId = byCustomer?.orgId ?? null;
  }
  if (!orgId) return; // not one of ours
  const existing = await getSubscriptionFresh(orgId);
  if (!existing) return;

  const status = mapStripeStatus(sub.status);
  const lapsed = status === "canceled" || status === "unpaid";
  const item = sub.items.data[0];
  const plan = isPaidPlan(sub.metadata?.plan) ? sub.metadata.plan : existing.plan;
  const lapsedAt = lapsed ? (existing.lapsedAt ?? sec(sub.ended_at) ?? sec(sub.canceled_at) ?? new Date()) : null;

  await db
    .update(clubSubscriptions)
    .set({
      plan,
      status,
      stripeCustomerId: customerId,
      stripeSubscriptionId: sub.id,
      trialEndsAt: sec(sub.trial_end),
      currentPeriodEnd: sec(item?.current_period_end),
      cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at != null,
      lapsedAt,
      updatedAt: new Date(),
    })
    .where(eq(clubSubscriptions.orgId, orgId));
}

async function getSubscriptionFresh(orgId: string) {
  const [row] = await db.select().from(clubSubscriptions).where(eq(clubSubscriptions.orgId, orgId)).limit(1);
  return row ?? null;
}

/** Stripe Checkout for a yearly plan. A card is always collected; a first-time signup gets the free trial, a renewal does not. */
export async function createCheckoutUrl(opts: { orgId: string; plan: PaidPlan }): Promise<string> {
  const row = await getSubscriptionFresh(opts.orgId);
  if (!row?.stripeCustomerId) throw new Error("This account has no billing customer yet.");
  const stripe = getStripe();
  const configuredPrice = opts.plan === "club" ? process.env.STRIPE_PRICE_CLUB : process.env.STRIPE_PRICE_INDIVIDUAL;
  const plan = PLANS[opts.plan];
  const firstTime = !row.stripeSubscriptionId;
  const app = getAppUrl();

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: row.stripeCustomerId,
    client_reference_id: opts.orgId,
    line_items: [
      configuredPrice
        ? { price: configuredPrice, quantity: 1 }
        : {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: plan.priceCents,
              recurring: { interval: "year" },
              product_data: { name: `Lineup Manager - ${plan.label} (yearly)` },
            },
          },
    ],
    payment_method_collection: "always",
    allow_promotion_codes: true,
    metadata: { orgId: opts.orgId, plan: opts.plan },
    subscription_data: {
      metadata: { orgId: opts.orgId, plan: opts.plan },
      ...(firstTime ? { trial_period_days: TRIAL_DAYS } : {}),
    },
    success_url: `${app}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${app}/billing?notice=checkout-canceled`,
  });
  if (!session.url) throw new Error("Stripe did not return a checkout address.");
  return session.url;
}

/** Stripe's hosted page for cards, invoices, plan changes and cancelling. */
export async function createPortalUrl(orgId: string): Promise<string> {
  const row = await getSubscriptionFresh(orgId);
  if (!row?.stripeCustomerId) throw new Error("This account has no billing customer yet.");
  const session = await getStripe().billingPortal.sessions.create({
    customer: row.stripeCustomerId,
    return_url: `${getAppUrl()}/billing`,
  });
  return session.url;
}

/**
 * Called when the coach comes back from Stripe Checkout. Reads the session straight from Stripe so
 * access starts immediately instead of waiting for the webhook. Only accepts a session that was
 * created for this account.
 */
export async function syncCheckoutSession(sessionId: string, orgId: string): Promise<boolean> {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
  if (session.client_reference_id !== orgId) return false;
  if (!session.subscription || typeof session.subscription === "string") return false;
  await applyStripeSubscription(session.subscription);
  return true;
}

/**
 * Ends an individual coach's yearly plan early (they merged into a club) and refunds the unused
 * part of the year to their card. A trial has nothing to refund. Returns the refunded cents.
 */
export async function cancelAndRefundUnused(orgId: string): Promise<number> {
  const row = await getSubscriptionFresh(orgId);
  if (!row?.stripeSubscriptionId || !row.stripeCustomerId) return 0;
  const stripe = getStripe();
  const sub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId);
  if (sub.status === "canceled") return 0;

  let refundCharge: { id: string; cents: number } | null = null;
  if (sub.status === "active") {
    const item = sub.items.data[0];
    const start = sec(item?.current_period_start);
    const end = sec(item?.current_period_end);
    if (start && end) {
      const charges = await stripe.charges.list({ customer: row.stripeCustomerId, limit: 10 });
      const paid = charges.data.find((c) => c.paid && !c.refunded && c.amount > 0);
      if (paid) {
        const cents = unusedRefundCents({ amountPaidCents: paid.amount, alreadyRefundedCents: paid.amount_refunded, periodStart: start, periodEnd: end });
        if (cents > 0) refundCharge = { id: paid.id, cents };
      }
    }
  }

  await stripe.subscriptions.cancel(sub.id);
  if (refundCharge) {
    await stripe.refunds.create({ charge: refundCharge.id, amount: refundCharge.cents });
    return refundCharge.cents;
  }
  return 0;
}
