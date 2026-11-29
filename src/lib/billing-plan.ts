/**
 * Pure rules for paid accounts - no database, Stripe or React in here so it is easy to test.
 *
 * Two self-serve plans, both billed yearly through Stripe with a 30-day free trial (card required):
 *   - individual coach: $30 / year, 1 team
 *   - club:             $300 / year, up to 12 teams
 * Clubs that existed before billing (no subscription row) and clubs a platform admin comps are
 * "comped": full access, no team limit. See access rules below for what a lapse does.
 */

export type BillingPlan = "individual" | "club" | "comped";
export type SubStatus = "incomplete" | "trialing" | "active" | "past_due" | "canceled" | "unpaid";

export const TRIAL_DAYS = 30;
/** After a subscription ends the club can still look at everything (read-only) for this long, then it is locked. */
export const READ_ONLY_DAYS = 30;

export const PLANS = {
  individual: { label: "Individual coach", priceCents: 3000, interval: "year", teamLimit: 1 },
  club: { label: "Club", priceCents: 30000, interval: "year", teamLimit: 12 },
} as const;
export type PaidPlan = keyof typeof PLANS;

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "individual" || value === "club";
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 === 0 ? 0 : 2 })}`;
}

/** How many teams a plan allows. A club with no subscription row (legacy) or a comped one is unlimited. */
export function teamLimit(plan: BillingPlan | null | undefined): number {
  if (plan === "individual") return PLANS.individual.teamLimit;
  if (plan === "club") return PLANS.club.teamLimit;
  return Number.POSITIVE_INFINITY;
}

export function canAddTeam(plan: BillingPlan | null | undefined, currentTeams: number, adding = 1): boolean {
  return currentTeams + adding <= teamLimit(plan);
}

export type SubLike = {
  plan: BillingPlan;
  status: SubStatus;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  lapsedAt: Date | null;
};

export type Access = "full" | "readonly" | "locked";

const DAY_MS = 86_400_000;

/** When a lapsed account stops being read-only and gets locked. */
export function lockDate(sub: Pick<SubLike, "lapsedAt">, now: Date): Date {
  return new Date((sub.lapsedAt ?? now).getTime() + READ_ONLY_DAYS * DAY_MS);
}

/**
 * What an account may do right now.
 *  - no subscription row (existing club) or comped -> full
 *  - trialing / active -> full (even if it is set to cancel at the end of the period)
 *  - past_due -> full: Stripe is still retrying the card, the banner nags instead
 *  - incomplete (checkout never finished) -> locked
 *  - canceled / unpaid -> read-only for READ_ONLY_DAYS after it lapsed, then locked
 */
export function accessFor(sub: SubLike | null | undefined, now: Date = new Date()): Access {
  if (!sub || sub.plan === "comped") return "full";
  switch (sub.status) {
    case "trialing":
    case "active":
    case "past_due":
      return "full";
    case "incomplete":
      return "locked";
    case "canceled":
    case "unpaid":
      return now < lockDate(sub, now) ? "readonly" : "locked";
  }
}

/** Stripe's subscription status -> ours. */
export function mapStripeStatus(status: string): SubStatus {
  switch (status) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
      return "past_due";
    case "unpaid":
      return "unpaid";
    case "incomplete":
      return "incomplete";
    case "canceled":
    case "incomplete_expired":
    case "paused":
    default:
      return "canceled";
  }
}

/** Whole days from `now` until `date` (0 once it has passed). */
export function daysUntil(date: Date, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((date.getTime() - now.getTime()) / DAY_MS));
}

export type Banner = { tone: "info" | "warn" | "danger"; text: string; cta: "billing" | "renew" | null };

/** The strip shown at the top of the app, or null when there is nothing to say. */
export function bannerFor(sub: SubLike | null | undefined, now: Date = new Date()): Banner | null {
  if (!sub || sub.plan === "comped") return null;
  const access = accessFor(sub, now);
  if (access === "readonly") {
    const days = daysUntil(lockDate(sub, now), now);
    return {
      tone: "danger",
      text: `Your subscription has ended, so your account is read-only. Renew within ${days} day${days === 1 ? "" : "s"} to keep editing and to avoid being locked out. Nothing has been deleted.`,
      cta: "renew",
    };
  }
  if (access === "locked") return null;
  if (sub.status === "past_due") {
    return { tone: "warn", text: "Your last payment didn't go through. Update your card to keep your account active.", cta: "billing" };
  }
  if (sub.status === "trialing" && sub.trialEndsAt) {
    const days = daysUntil(sub.trialEndsAt, now);
    if (days <= 7) {
      return { tone: "info", text: `Your free trial ends in ${days} day${days === 1 ? "" : "s"}. Your card is charged then unless you cancel.`, cta: "billing" };
    }
    return null;
  }
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd) {
    const days = daysUntil(sub.currentPeriodEnd, now);
    return { tone: "warn", text: `Your subscription is set to end in ${days} day${days === 1 ? "" : "s"}. Renew to keep your account.`, cta: "billing" };
  }
  return null;
}

/**
 * Refund owed when an individual coach merges into a club and their yearly plan is canceled early:
 * the unused part of the period they paid for. A trial (nothing paid) refunds nothing. Never more
 * than what is still refundable on the charge.
 */
export function unusedRefundCents(opts: {
  amountPaidCents: number;
  alreadyRefundedCents?: number;
  periodStart: Date;
  periodEnd: Date;
  now?: Date;
}): number {
  const now = opts.now ?? new Date();
  const total = opts.periodEnd.getTime() - opts.periodStart.getTime();
  if (total <= 0 || opts.amountPaidCents <= 0) return 0;
  const remaining = Math.min(total, Math.max(0, opts.periodEnd.getTime() - now.getTime()));
  const prorated = Math.floor((opts.amountPaidCents * remaining) / total);
  const refundable = Math.max(0, opts.amountPaidCents - (opts.alreadyRefundedCents ?? 0));
  return Math.min(prorated, refundable);
}
