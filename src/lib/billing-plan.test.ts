import { describe, expect, it } from "vitest";
import {
  PLANS,
  READ_ONLY_DAYS,
  accessFor,
  bannerFor,
  canAddTeam,
  formatPrice,
  isPaidPlan,
  lockDate,
  mapStripeStatus,
  teamLimit,
  unusedRefundCents,
  type SubLike,
} from "./billing-plan";

const NOW = new Date("2026-12-01T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const sub = (over: Partial<SubLike> = {}): SubLike => ({
  plan: "club",
  status: "active",
  trialEndsAt: null,
  currentPeriodEnd: day(200),
  cancelAtPeriodEnd: false,
  lapsedAt: null,
  ...over,
});

describe("plans", () => {
  it("has the agreed prices and team limits", () => {
    expect(PLANS.individual.priceCents).toBe(3000);
    expect(PLANS.club.priceCents).toBe(30000);
    expect(teamLimit("individual")).toBe(1);
    expect(teamLimit("club")).toBe(12);
    expect(teamLimit("comped")).toBe(Infinity);
    expect(teamLimit(null)).toBe(Infinity);
  });
  it("enforces the team cap", () => {
    expect(canAddTeam("individual", 0)).toBe(true);
    expect(canAddTeam("individual", 1)).toBe(false);
    expect(canAddTeam("club", 11)).toBe(true);
    expect(canAddTeam("club", 12)).toBe(false);
    expect(canAddTeam("club", 8, 5)).toBe(false); // moving 5 teams into a club with 8
    expect(canAddTeam(null, 500)).toBe(true);
  });
  it("formats prices and recognises paid plans", () => {
    expect(formatPrice(3000)).toBe("$30");
    expect(formatPrice(30000)).toBe("$300");
    expect(formatPrice(1250)).toBe("$12.50");
    expect(isPaidPlan("club")).toBe(true);
    expect(isPaidPlan("comped")).toBe(false);
  });
});

describe("access", () => {
  it("is full for legacy and comped clubs", () => {
    expect(accessFor(null, NOW)).toBe("full");
    expect(accessFor(sub({ plan: "comped", status: "canceled", lapsedAt: day(-90) }), NOW)).toBe("full");
  });
  it("is full while trialing, active or past due", () => {
    for (const status of ["trialing", "active", "past_due"] as const) expect(accessFor(sub({ status }), NOW)).toBe("full");
    expect(accessFor(sub({ cancelAtPeriodEnd: true }), NOW)).toBe("full");
  });
  it("is locked until checkout is finished", () => {
    expect(accessFor(sub({ status: "incomplete" }), NOW)).toBe("locked");
  });
  it("is read-only for 30 days after a lapse, then locked", () => {
    const lapsed = (daysAgo: number) => sub({ status: "canceled", lapsedAt: day(-daysAgo) });
    expect(accessFor(lapsed(0), NOW)).toBe("readonly");
    expect(accessFor(lapsed(READ_ONLY_DAYS - 1), NOW)).toBe("readonly");
    expect(accessFor(lapsed(READ_ONLY_DAYS + 1), NOW)).toBe("locked");
    expect(accessFor(sub({ status: "unpaid", lapsedAt: day(-3) }), NOW)).toBe("readonly");
  });
  it("treats a lapse with no recorded date as starting now", () => {
    expect(accessFor(sub({ status: "canceled", lapsedAt: null }), NOW)).toBe("readonly");
    expect(lockDate({ lapsedAt: null }, NOW).getTime()).toBe(day(READ_ONLY_DAYS).getTime());
  });
});

describe("stripe status mapping", () => {
  it("maps known and unknown statuses", () => {
    expect(mapStripeStatus("trialing")).toBe("trialing");
    expect(mapStripeStatus("active")).toBe("active");
    expect(mapStripeStatus("past_due")).toBe("past_due");
    expect(mapStripeStatus("unpaid")).toBe("unpaid");
    expect(mapStripeStatus("incomplete")).toBe("incomplete");
    expect(mapStripeStatus("incomplete_expired")).toBe("canceled");
    expect(mapStripeStatus("paused")).toBe("canceled");
    expect(mapStripeStatus("canceled")).toBe("canceled");
    expect(mapStripeStatus("something_new")).toBe("canceled");
  });
});

describe("banner", () => {
  it("says nothing for a healthy account or a comped one", () => {
    expect(bannerFor(sub(), NOW)).toBeNull();
    expect(bannerFor(null, NOW)).toBeNull();
    expect(bannerFor(sub({ plan: "comped" }), NOW)).toBeNull();
  });
  it("warns about a failed payment", () => {
    expect(bannerFor(sub({ status: "past_due" }), NOW)?.tone).toBe("warn");
  });
  it("counts down the last week of a trial only", () => {
    expect(bannerFor(sub({ status: "trialing", trialEndsAt: day(20) }), NOW)).toBeNull();
    expect(bannerFor(sub({ status: "trialing", trialEndsAt: day(3) }), NOW)?.text).toContain("3 days");
    expect(bannerFor(sub({ status: "trialing", trialEndsAt: day(1) }), NOW)?.text).toContain("1 day.");
  });
  it("tells a read-only account how long it has", () => {
    const b = bannerFor(sub({ status: "canceled", lapsedAt: day(-10) }), NOW);
    expect(b?.tone).toBe("danger");
    expect(b?.text).toContain("20 days");
    expect(b?.cta).toBe("renew");
  });
  it("mentions a pending cancellation", () => {
    expect(bannerFor(sub({ cancelAtPeriodEnd: true, currentPeriodEnd: day(12) }), NOW)?.text).toContain("12 days");
  });
});

describe("unused refund", () => {
  const start = new Date("2026-01-01T00:00:00Z");
  const end = new Date("2027-01-01T00:00:00Z");
  it("refunds the unused share of the year", () => {
    const now = new Date("2026-07-02T12:00:00Z"); // about half way
    const r = unusedRefundCents({ amountPaidCents: 3000, periodStart: start, periodEnd: end, now });
    expect(r).toBeGreaterThan(1400);
    expect(r).toBeLessThan(1600);
  });
  it("refunds almost everything right after paying and nothing after the period", () => {
    expect(unusedRefundCents({ amountPaidCents: 3000, periodStart: start, periodEnd: end, now: start })).toBe(3000);
    expect(unusedRefundCents({ amountPaidCents: 3000, periodStart: start, periodEnd: end, now: new Date("2027-02-01T00:00:00Z") })).toBe(0);
  });
  it("refunds nothing for a trial and never more than is refundable", () => {
    expect(unusedRefundCents({ amountPaidCents: 0, periodStart: start, periodEnd: end, now: start })).toBe(0);
    expect(unusedRefundCents({ amountPaidCents: 3000, alreadyRefundedCents: 2900, periodStart: start, periodEnd: end, now: start })).toBe(100);
    expect(unusedRefundCents({ amountPaidCents: 3000, periodStart: end, periodEnd: start, now: start })).toBe(0);
  });
});
