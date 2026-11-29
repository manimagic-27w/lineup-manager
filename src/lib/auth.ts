import "server-only";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "./db";
import { teamCoaches, teams } from "./db/schema";
import { getClubGender } from "./club";
import { getOrgAccess } from "./billing";
import { isPlatformAdminId } from "./platform-admin";

/**
 * Authorization model (replaces the old Hub Sheet's Admins/Coaches tabs entirely):
 *  - A "club" is a Clerk Organization. `teams.orgId` scopes every team to one club.
 *  - `org:admin` (a Clerk built-in org role) can manage every team in the club - create teams,
 *    assign coaches, edit anything. This replaces the Hub "Admins" tab.
 *  - `team_coaches` is the one thing Clerk doesn't know about on its own: which teams, within
 *    a club, a given org member (coach) can see. This replaces the Hub "Coaches" tab.
 */

/** Requires a signed-in user with an active organization. Redirects otherwise. */
export async function requireOrgSession() {
  const session = await auth();
  if (!session.userId) {
    redirect("/sign-in");
  }
  if (!session.orgId) {
    redirect("/select-org");
  }
  return session as typeof session & { userId: string; orgId: string };
}

export async function isCurrentUserOrgAdmin() {
  const session = await auth();
  return session.has({ role: "org:admin" });
}

/**
 * Read-only mode for a lapsed subscription. Every change to the data goes through a server action,
 * and Next marks those requests with a `next-action` header - so one check here covers them all,
 * while page loads (which carry no such header) keep working so a lapsed club can still look at
 * everything. Platform admins are exempt. Actions that only READ data for the signed-in coach (the
 * offline snapshot, film download links) pass `allowReadOnly`. Sends the coach to the billing page.
 */
async function enforceWritable(orgId: string, userId: string, allowReadOnly: boolean | undefined) {
  if (allowReadOnly) return;
  if (isPlatformAdminId(userId, process.env.PLATFORM_ADMIN_USER_IDS)) return;
  if (!(await headers()).has("next-action")) return;
  if ((await getOrgAccess(orgId)) !== "full") redirect("/billing?notice=readonly");
}

/** Requires a signed-in user who is an `org:admin` of their active club. */
export async function requireOrgAdmin() {
  const session = await requireOrgSession();
  if (!session.has({ role: "org:admin" })) {
    redirect("/");
  }
  await enforceWritable(session.orgId, session.userId, false);
  return session;
}

/**
 * The actual access check behind requireTeamAccess below, split out so it can be reused
 * somewhere that needs a plain pass/fail instead of a page redirect - specifically the Pusher
 * channel-auth route (src/app/api/pusher/auth/route.ts), which has to answer a fetch from
 * pusher-js with a 403, not a redirect. Returns null for "signed out," "no active org," "team
 * doesn't exist," "team belongs to a different club," and "not an admin or assigned coach" -
 * every one of those collapses to the same "can't see this team" outcome for the caller.
 */
export async function checkTeamAccess(teamId: string) {
  const session = await auth();
  if (!session.userId || !session.orgId) return null;
  const { userId, orgId } = session;

  const [team] = await db
    .select()
    .from(teams)
    .where(and(eq(teams.id, teamId), eq(teams.orgId, orgId)))
    .limit(1);
  if (!team) return null;

  const isAdmin = session.has({ role: "org:admin" });
  if (!isAdmin) {
    const [coach] = await db
      .select()
      .from(teamCoaches)
      .where(and(eq(teamCoaches.teamId, teamId), eq(teamCoaches.userId, userId)))
      .limit(1);
    if (!coach) return null;
  }

  // The club decides girls vs boys; hand it back on the team so callers can keep using
  // team.gender. A club that somehow has no setting falls back to girls rather than failing.
  const gender = (await getClubGender(orgId)) ?? "girls";

  return { team: { ...team, gender }, userId, orgId, isAdmin };
}

/**
 * Loads a team scoped to the caller's active club and verifies the caller may see it:
 * org admins can access every team in the club; everyone else needs a `team_coaches` row.
 * Redirects to the dashboard if the team doesn't exist, belongs to a different club, or the
 * caller has no access.
 */
export async function requireTeamAccess(teamId: string, opts?: { allowReadOnly?: boolean }) {
  const access = await checkTeamAccess(teamId);
  if (!access) {
    redirect("/");
  }
  await enforceWritable(access.orgId, access.userId, opts?.allowReadOnly);
  return access;
}
