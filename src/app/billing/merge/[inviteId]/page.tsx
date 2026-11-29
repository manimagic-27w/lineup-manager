import Link from "next/link";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { auth, clerkClient, currentUser } from "@clerk/nextjs/server";
import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { MergeClient } from "@/components/merge-client";
import { db } from "@/lib/db";
import { mergeInvites, teams } from "@/lib/db/schema";
import { getSubscription, toSubLike } from "@/lib/billing";
import { accessFor, canAddTeam, type BillingPlan } from "@/lib/billing-plan";
import { getClubGender } from "@/lib/club";

// A club invited this individual coach to move their team into the club. This page explains what
// happens and runs it (see mergeIntoClub in actions/billing.ts).
export default async function MergePage({ params }: { params: Promise<{ inviteId: string }> }) {
  const { inviteId } = await params;
  const session = await auth();
  if (!session.userId) redirect("/sign-in");
  if (!session.orgId) redirect("/select-org");
  const orgId = session.orgId;

  const valid = /^[0-9a-f-]{36}$/i.test(inviteId);
  const [invite] = valid ? await db.select().from(mergeInvites).where(eq(mergeInvites.id, inviteId)).limit(1) : [];
  const user = await currentUser();
  const emails = (user?.emailAddresses ?? []).filter((e) => e.verification?.status === "verified").map((e) => e.emailAddress.toLowerCase());

  let problem: string | null = null;
  let clubName = "";
  let teamNames: string[] = [];
  const own = await getSubscription(orgId);

  if (!invite || invite.status !== "pending") problem = "This invitation has already been used or was withdrawn.";
  else if (!emails.includes(invite.email)) problem = "This invitation was sent to a different email address. Sign in with that address to use it.";
  else if (!own || own.plan !== "individual") problem = "Open your individual coach account first (use the club switcher at the top), then come back to this page.";
  else if (!session.has({ role: "org:admin" })) problem = "Only the owner of the account can move its team.";

  if (!problem && invite) {
    const clerk = await clerkClient();
    try {
      clubName = (await clerk.organizations.getOrganization({ organizationId: invite.clubOrgId })).name;
    } catch {
      problem = "That club no longer exists.";
    }
    if (!problem) {
      const [mine, theirs, clubSub, myGender, clubGender] = await Promise.all([
        db.select({ name: teams.name }).from(teams).where(eq(teams.orgId, orgId)),
        db.select({ n: sql<number>`count(*)::int` }).from(teams).where(eq(teams.orgId, invite.clubOrgId)),
        getSubscription(invite.clubOrgId),
        getClubGender(orgId),
        getClubGender(invite.clubOrgId),
      ]);
      teamNames = mine.map((t) => t.name);
      if (clubSub && accessFor(toSubLike(clubSub)) !== "full") problem = `${clubName}'s subscription isn't active right now. Ask the club admin to renew it.`;
      else if (teamNames.length === 0) problem = "There are no teams in your account to move.";
      else if (!canAddTeam(clubSub ? (clubSub.plan as BillingPlan) : null, theirs[0]?.n ?? 0, teamNames.length)) problem = `${clubName} is at its team limit. Ask the club admin about it.`;
      else if (myGender && clubGender && myGender !== clubGender) problem = `Your team is set up as a ${myGender} team and ${clubName} is a ${clubGender} club, so it can't be moved in.`;
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <Logo className="text-xl sm:text-2xl" />
        <UserButton />
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 space-y-6 px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Move into {clubName || "a club"}</h1>
        {problem || !invite ? (
          <>
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{problem}</p>
            <Link href="/billing" className="text-sm font-medium text-brand-blue hover:underline">
              &larr; Back to billing
            </Link>
          </>
        ) : (
          <MergeClient inviteId={invite.id} clubName={clubName} teamNames={teamNames} />
        )}
      </main>
    </div>
  );
}
