"use server";

import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth, clerkClient, currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { clubSettings, clubSubscriptions, mergeInvites, teams, TEAM_GENDERS } from "@/lib/db/schema";
import { requireOrgAdmin } from "@/lib/auth";
import { getClubGender } from "@/lib/club";
import { getAppUrl } from "@/lib/app-url";
import { logActivity } from "@/lib/activity";
import { getStripe, stripeConfigured } from "@/lib/stripe";
import { cancelAndRefundUnused, createCheckoutUrl, createPortalUrl, getSubscription, toSubLike } from "@/lib/billing";
import { accessFor, canAddTeam, isPaidPlan, type BillingPlan, type PaidPlan } from "@/lib/billing-plan";
import { insertTeamWithCoach } from "@/lib/team-create";
import { findVerifiedUserByEmail, isOrgMember } from "@/lib/org-members";

// Self-serve accounts: a coach signs up as an individual coach ($30/yr, 1 team) or starts a club
// ($300/yr, up to 12 teams), pays through Stripe Checkout after a 30-day card-required trial, and an
// individual coach can later move into a club that signs up. See lib/billing-plan.ts for the rules.
// These actions deliberately do NOT use requireTeamAccess/requireOrgAdmin for the money steps, so a
// lapsed (read-only or locked) account can still reach checkout and the billing portal to pay.

const GENDER_KEYS = TEAM_GENDERS.map((t) => t.key) as [string, ...string[]];

function clerkMessage(e: unknown): string {
  const err = e as { errors?: { longMessage?: string; message?: string }[]; message?: string };
  return err?.errors?.[0]?.longMessage ?? err?.errors?.[0]?.message ?? err?.message ?? "Something went wrong.";
}

function back(kind: "notice" | "error" | "ok", value: string): never {
  redirect(`/billing?${kind}=${encodeURIComponent(value)}`);
}

/** Signed in with an active account. Admins only for anything that spends or changes money. */
async function billingSession(requireAdmin: boolean) {
  const session = await auth();
  if (!session.userId) redirect("/sign-in");
  if (!session.orgId) redirect("/select-org");
  if (requireAdmin && !session.has({ role: "org:admin" })) back("notice", "admin-only");
  return { userId: session.userId, orgId: session.orgId };
}

async function myVerifiedEmails(): Promise<string[]> {
  const user = await currentUser();
  return (user?.emailAddresses ?? [])
    .filter((e) => e.verification?.status === "verified")
    .map((e) => e.emailAddress.toLowerCase());
}

/* ------------------------------------------------------------------ */
/* Sign-up: create the account (club or individual) and start checkout */
/* ------------------------------------------------------------------ */

const startSchema = z.object({
  plan: z.enum(["individual", "club"]),
  clubName: z.string().trim().max(120).optional(),
  teamName: z.string().trim().min(1, "Enter your team's name.").max(120),
  gender: z.enum(GENDER_KEYS),
});

export type StartAccountResult = { ok: true; orgId: string; next: string } | { ok: false; error: string };

/**
 * Creates the Clerk organization (the signed-in coach becomes its admin), the club's girls/boys
 * setting, the first team, a "waiting for payment" subscription row and a Stripe customer, then
 * returns the Stripe Checkout address. The browser activates the new organization first
 * (Clerk only lets the browser do that), then goes to Stripe.
 */
export async function startAccount(input: z.input<typeof startSchema>): Promise<StartAccountResult> {
  const session = await auth();
  if (!session.userId) return { ok: false, error: "Please sign in first." };
  if (!stripeConfigured()) return { ok: false, error: "Payments aren't set up yet. Please try again soon." };
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const { plan, teamName, gender } = parsed.data;
  const orgName = plan === "club" ? parsed.data.clubName?.trim() : teamName;
  if (!orgName) return { ok: false, error: "Enter your club's name." };
  const userId = session.userId;

  const clerk = await clerkClient();
  let orgId: string;
  try {
    const org = await clerk.organizations.createOrganization({ name: orgName, createdBy: userId });
    orgId = org.id;
  } catch (e) {
    return { ok: false, error: `Couldn't create your account: ${clerkMessage(e)}` };
  }

  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  let customerId: string;
  try {
    const customer = await getStripe().customers.create({ email, name: orgName, metadata: { orgId, userId } });
    customerId = customer.id;
  } catch (e) {
    await clerk.organizations.deleteOrganization(orgId).catch(() => {});
    return { ok: false, error: `Couldn't reach our payment provider: ${clerkMessage(e)}` };
  }

  await db.insert(clubSettings).values({ orgId, gender }).onConflictDoNothing();
  await insertTeamWithCoach({ orgId, userId, name: teamName });
  await db.insert(clubSubscriptions).values({ orgId, plan, status: "incomplete", stripeCustomerId: customerId, createdBy: userId });

  let next = "/billing";
  try {
    next = await createCheckoutUrl({ orgId, plan });
  } catch {
    // The account exists; they can finish checkout from the billing page.
  }
  return { ok: true, orgId, next };
}

/* ------------------------------------------------------------------ */
/* Pay / manage                                                         */
/* ------------------------------------------------------------------ */

/** "Finish checkout" / "Renew": a new Stripe Checkout for the account's plan (no second free trial). */
export async function startCheckout() {
  const { orgId } = await billingSession(true);
  const sub = await getSubscription(orgId);
  if (!sub || !isPaidPlan(sub.plan)) back("error", "This account doesn't have a paid plan to renew.");
  let url: string;
  try {
    url = await createCheckoutUrl({ orgId, plan: sub.plan as PaidPlan });
  } catch (e) {
    back("error", `Couldn't open checkout: ${clerkMessage(e)}`);
  }
  redirect(url);
}

/** Opens Stripe's billing portal (update card, invoices, cancel). */
export async function openBillingPortal() {
  const { orgId } = await billingSession(true);
  let url: string;
  try {
    url = await createPortalUrl(orgId);
  } catch (e) {
    back("error", `Couldn't open the billing page: ${clerkMessage(e)}`);
  }
  redirect(url);
}

/* ------------------------------------------------------------------ */
/* Merge an individual coach into a club                                */
/* ------------------------------------------------------------------ */

const inviteSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address.") });

/**
 * Club admin: invite an individual coach to move their team into this club. They get the normal
 * club invitation email (as a coach) and a merge invitation that authorises the move.
 */
export async function inviteCoachToMerge(formData: FormData) {
  const session = await requireOrgAdmin();
  const parsed = inviteSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) back("error", parsed.error.issues[0]?.message ?? "Enter a valid email address.");
  const email = parsed.data.email;

  const sub = await getSubscription(session.orgId);
  if (sub && sub.plan === "individual") back("error", "Only a club account can invite coaches to merge.");

  const existing = await db
    .select({ id: mergeInvites.id })
    .from(mergeInvites)
    .where(and(eq(mergeInvites.clubOrgId, session.orgId), eq(mergeInvites.email, email), eq(mergeInvites.status, "pending")))
    .limit(1);
  if (existing.length > 0) back("error", `${email} already has a pending invitation.`);

  const clerk = await clerkClient();
  try {
    // If they already have an account, add them to the club directly (nothing to accept); if they're
    // already in it there's nothing to do; otherwise send the club invitation.
    const existing = await findVerifiedUserByEmail(email);
    if (existing) {
      if (!(await isOrgMember(existing.id, session.orgId))) {
        await clerk.organizations.createOrganizationMembership({
          organizationId: session.orgId,
          userId: existing.id,
          role: "org:member",
        });
      }
    } else {
      await clerk.organizations.createOrganizationInvitation({
        organizationId: session.orgId,
        emailAddress: email,
        role: "org:member",
        inviterUserId: session.userId,
        redirectUrl: `${getAppUrl()}/billing`,
      });
    }
  } catch (e) {
    back("error", `Couldn't send the invitation: ${clerkMessage(e)}`);
  }

  await db.insert(mergeInvites).values({ clubOrgId: session.orgId, email, invitedBy: session.userId });
  revalidatePath("/billing");
  back("ok", `Invited ${email}. They can move their team in from their Billing page (if they had no account yet, they'll get an email first).`);
}

export async function revokeMergeInvite(formData: FormData) {
  const session = await requireOrgAdmin();
  const id = z.string().uuid().parse(formData.get("inviteId"));
  await db
    .update(mergeInvites)
    .set({ status: "revoked" })
    .where(and(eq(mergeInvites.id, id), eq(mergeInvites.clubOrgId, session.orgId), eq(mergeInvites.status, "pending")));
  revalidatePath("/billing");
  back("notice", "revoked");
}

export type MergeResult = { ok: true; clubOrgId: string; refundCents: number } | { ok: false; error: string; needsAccept?: boolean };

/**
 * An individual coach moves their team(s) into the club that invited them. Checks, in order: the
 * invitation is theirs and still open, they have joined the club, the club's plan is in good
 * standing and has room, and the girls/boys setting matches. Then the teams change club (players,
 * lineups, games and stats go with them), the invitation is used up, and the coach's own yearly plan
 * is canceled with a refund of the unused time.
 */
export async function mergeIntoClub(inviteId: string): Promise<MergeResult> {
  const session = await auth();
  if (!session.userId) return { ok: false, error: "Please sign in first." };
  if (!session.orgId || !session.has({ role: "org:admin" })) return { ok: false, error: "Open your own coach account first, then try again." };
  const userId = session.userId;
  const individualOrgId = session.orgId;

  const id = z.string().uuid().safeParse(inviteId);
  if (!id.success) return { ok: false, error: "That invitation isn't valid." };

  const own = await getSubscription(individualOrgId);
  if (!own || own.plan !== "individual") return { ok: false, error: "Only an individual coach account can be merged into a club." };

  const [invite] = await db.select().from(mergeInvites).where(eq(mergeInvites.id, id.data)).limit(1);
  if (!invite || invite.status !== "pending") return { ok: false, error: "This invitation has already been used or was withdrawn." };
  const emails = await myVerifiedEmails();
  if (!emails.includes(invite.email)) return { ok: false, error: "This invitation was sent to a different email address." };
  const clubOrgId = invite.clubOrgId;

  const clerk = await clerkClient();
  const memberships = await clerk.users.getOrganizationMembershipList({ userId, limit: 100 });
  const club = memberships.data.find((m) => m.organization.id === clubOrgId)?.organization;
  if (!club) return { ok: false, error: "Accept the club's invitation first, then try again.", needsAccept: true };

  const clubSub = await getSubscription(clubOrgId);
  if (clubSub && accessFor(toSubLike(clubSub)) !== "full") return { ok: false, error: "The club's subscription isn't active right now. Ask the club admin to renew it." };
  const clubPlan: BillingPlan | null = clubSub ? (clubSub.plan as BillingPlan) : null;

  const [mine, theirs] = await Promise.all([
    db.select({ id: teams.id }).from(teams).where(eq(teams.orgId, individualOrgId)),
    db.select({ n: sql<number>`count(*)::int` }).from(teams).where(eq(teams.orgId, clubOrgId)),
  ]);
  if (mine.length === 0) return { ok: false, error: "There are no teams in your account to move." };
  if (!canAddTeam(clubPlan, theirs[0]?.n ?? 0, mine.length)) return { ok: false, error: "The club is at its team limit. Ask the club admin about it." };

  const [myGender, clubGender] = await Promise.all([getClubGender(individualOrgId), getClubGender(clubOrgId)]);
  if (myGender && clubGender && myGender !== clubGender) {
    return { ok: false, error: `Your team is set up as a ${myGender} team and this club is a ${clubGender} club, so it can't be moved in.` };
  }

  // Use up the invitation exactly once, then move the teams.
  const claimed = await db
    .update(mergeInvites)
    .set({ status: "accepted", acceptedAt: new Date() })
    .where(and(eq(mergeInvites.id, invite.id), eq(mergeInvites.status, "pending")))
    .returning({ id: mergeInvites.id });
  if (claimed.length === 0) return { ok: false, error: "This invitation has already been used." };
  await db.update(teams).set({ orgId: clubOrgId }).where(eq(teams.orgId, individualOrgId));

  let refundCents = 0;
  try {
    refundCents = await cancelAndRefundUnused(individualOrgId);
  } catch {
    // The teams have moved; the coach's own plan can be canceled from the billing portal if this failed.
  }
  await db
    .update(clubSubscriptions)
    .set({ status: "canceled", lapsedAt: new Date(), cancelAtPeriodEnd: false, mergedIntoOrgId: clubOrgId, updatedAt: new Date() })
    .where(eq(clubSubscriptions.orgId, individualOrgId));

  await Promise.all(
    mine.map((t) => logActivity({ teamId: t.id, actorUserId: userId, action: "team_moved_to_club", details: club.name })),
  );
  revalidatePath("/", "layout");
  return { ok: true, clubOrgId, refundCents };
}
