import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";
import { UserButton as ClerkUserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { OrgSwitcher } from "@/components/org-switcher";
import { SubmitButton } from "@/components/submit-button";
import { inviteCoachToMerge, openBillingPortal, revokeMergeInvite, startCheckout } from "@/actions/billing";
import { db } from "@/lib/db";
import { mergeInvites, teams } from "@/lib/db/schema";
import { getSubscription, toSubLike } from "@/lib/billing";
import { PLANS, TRIAL_DAYS, accessFor, daysUntil, formatPrice, lockDate, teamLimit } from "@/lib/billing-plan";
import { getPendingMergeInvites } from "@/lib/merge-invites";
import { isCurrentUserPlatformAdmin } from "@/lib/platform";

const NOTICES: Record<string, string> = {
  readonly: "Your subscription has ended, so changes are turned off. Renew below to keep editing.",
  "team-limit": "Your plan's team limit has been reached.",
  "checkout-canceled": "Checkout was canceled. You haven't been charged.",
  "admin-only": "Only a club admin can change billing.",
  revoked: "That invitation was withdrawn.",
};

const date = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "");

const STATUS_LABEL: Record<string, string> = {
  incomplete: "Waiting for payment details",
  trialing: "Free trial",
  active: "Active",
  past_due: "Payment failed",
  canceled: "Ended",
  unpaid: "Unpaid",
};

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string; ok?: string }> }) {
  const session = await auth();
  if (!session.userId) redirect("/sign-in");
  if (!session.orgId) redirect("/select-org");
  const orgId = session.orgId;
  const isAdmin = session.has({ role: "org:admin" });
  const params = await searchParams;

  const row = await getSubscription(orgId);
  const sub = row ? toSubLike(row) : null;
  const access = accessFor(sub);
  const platformAdmin = await isCurrentUserPlatformAdmin();

  const [{ n: teamCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(teams).where(eq(teams.orgId, orgId));
  const isClub = !row || row.plan !== "individual";
  const limit = teamLimit(row ? (row.plan as "individual" | "club" | "comped") : null);

  // Merge: an individual coach sees invitations to join a club; a club admin manages the ones it sent.
  const incoming = row?.plan === "individual" && isAdmin ? await getPendingMergeInvites() : [];
  const sent =
    row?.plan === "club" && isAdmin
      ? await db
          .select()
          .from(mergeInvites)
          .where(and(eq(mergeInvites.clubOrgId, orgId), eq(mergeInvites.status, "pending")))
          .orderBy(desc(mergeInvites.createdAt))
      : [];

  const notice = params.notice
    ? params.notice === "team-limit"
      ? row?.plan === "individual"
        ? `The individual plan includes ${PLANS.individual.teamLimit} team. To add more teams, start a club account (up to ${PLANS.club.teamLimit} teams) or ask your club to invite you.`
        : `A club account includes up to ${PLANS.club.teamLimit} teams, and you have ${teamCount}.`
      : NOTICES[params.notice]
    : null;

  const planName = row ? (row.plan === "comped" ? "Complimentary" : PLANS[row.plan as "individual" | "club"].label) : "Club (complimentary)";
  const lapsed = row && (row.status === "canceled" || row.status === "unpaid");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex items-center gap-4">
          <Logo className="text-xl sm:text-2xl" />
          <OrgSwitcher />
        </div>
        <ClerkUserButton />
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 py-10">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-slate-900">Billing</h1>
          {(access !== "locked" || platformAdmin) && (
            <Link href="/" className="text-sm font-medium text-brand-blue hover:underline">
              &larr; Back to your teams
            </Link>
          )}
        </div>

        {params.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{params.ok}</p>}
        {params.error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{params.error}</p>}
        {notice && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}
        {access === "locked" && row && row.status !== "incomplete" && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">Your account is locked because the subscription ended more than 30 days ago. Renew below to get everything back - nothing has been deleted.</p>
        )}

        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">{planName}</h2>
            {row && row.plan !== "comped" && <span className="text-sm text-slate-600">{formatPrice(PLANS[row.plan as "individual" | "club"].priceCents)} / year</span>}
          </div>

          {!row || row.plan === "comped" ? (
            <p className="text-sm text-slate-600">Your account has full access and no billing is needed.</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-medium text-slate-900">{row.mergedIntoOrgId ? "Moved into a club" : STATUS_LABEL[row.status] ?? row.status}</dd>
              {row.status === "trialing" && row.trialEndsAt && (
                <>
                  <dt className="text-slate-500">Trial ends</dt>
                  <dd className="text-slate-900">
                    {date(row.trialEndsAt)} ({daysUntil(row.trialEndsAt)} days). Your card is charged then unless you cancel.
                  </dd>
                </>
              )}
              {row.status === "active" && row.currentPeriodEnd && (
                <>
                  <dt className="text-slate-500">{row.cancelAtPeriodEnd ? "Ends" : "Renews"}</dt>
                  <dd className="text-slate-900">{date(row.currentPeriodEnd)}</dd>
                </>
              )}
              {lapsed && access === "readonly" && (
                <>
                  <dt className="text-slate-500">Read-only until</dt>
                  <dd className="text-slate-900">{date(lockDate(sub!, new Date()))}, then locked</dd>
                </>
              )}
              <dt className="text-slate-500">Teams</dt>
              <dd className="text-slate-900">
                {teamCount} of {Number.isFinite(limit) ? limit : "unlimited"}
              </dd>
            </dl>
          )}

          {row && row.plan !== "comped" && !row.mergedIntoOrgId && (
            <div className="flex flex-wrap gap-2 pt-1">
              {isAdmin ? (
                <>
                  {(row.status === "incomplete" || lapsed) && (
                    <form action={startCheckout}>
                      <SubmitButton pendingLabel="Opening checkout…">{row.status === "incomplete" ? `Start your ${TRIAL_DAYS}-day free trial` : "Renew"}</SubmitButton>
                    </form>
                  )}
                  {row.stripeCustomerId && row.status !== "incomplete" && (
                    <form action={openBillingPortal}>
                      <SubmitButton variant="secondary" pendingLabel="Opening…">
                        Manage billing &amp; invoices
                      </SubmitButton>
                    </form>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">Ask your club admin to manage billing.</p>
              )}
            </div>
          )}
        </section>

        {incoming.length > 0 && (
          <section className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-4">
            <h2 className="text-base font-semibold text-sky-900">Move your team into a club</h2>
            {incoming.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-sky-900">
                <span>
                  <strong>{i.clubName}</strong> invited you to move your team into their club.
                </span>
                <Link href={`/billing/merge/${i.id}`} className="rounded-md bg-brand-orange px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-orange-light">
                  Review
                </Link>
              </div>
            ))}
          </section>
        )}

        {row?.plan === "club" && isAdmin && (
          <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-base font-semibold text-slate-900">Bring in an individual coach</h2>
            <p className="text-sm text-slate-600">
              Does a coach in your club already have their own $30 account? Invite them with the email they signed up with. They accept, move their team into your club (players, lineups, games and stats all come along), and their own plan is canceled with a refund for the unused time.
            </p>
            <form action={inviteCoachToMerge} className="flex flex-wrap items-center gap-2">
              <input type="email" name="email" required placeholder="coach@example.com" aria-label="Coach email" className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
              <SubmitButton pendingLabel="Sending…">Send invitation</SubmitButton>
            </form>
            {sent.length > 0 && (
              <ul className="divide-y divide-slate-100 text-sm">
                {sent.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="text-slate-700">{i.email} &ndash; waiting for them to move in</span>
                    <form action={revokeMergeInvite}>
                      <input type="hidden" name="inviteId" value={i.id} />
                      <SubmitButton variant="secondary" pendingLabel="…">
                        Withdraw
                      </SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {!isClub && (
          <p className="text-center text-xs text-slate-500">
            Coaching for a club that also uses Lineup Manager? Ask the club admin to invite you from their Billing page - your team moves into the club and you&apos;re refunded for the unused time.
          </p>
        )}
      </main>
    </div>
  );
}
