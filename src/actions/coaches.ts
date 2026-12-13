"use server";

import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { getAppUrl } from "@/lib/app-url";
import { teamCoaches, teams, pendingCoachAssignments } from "@/lib/db/schema";
import { requireOrgAdmin, requireOrgSession, requireTeamAccess } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { broadcastTeamUpdate } from "@/lib/pusher-server";
import { clerkErrorMessage, describeAccountForEmail, findVerifiedUserByEmail, isOrgMember } from "@/lib/org-members";

/**
 * Coach management has two layers, mirroring the plan doc:
 *  - Club membership lives entirely in Clerk (an org invitation, accepted, becomes an
 *    `org:member`). We never store users locally.
 *  - Which *teams* within the club a member coaches is `team_coaches`, the one thing Clerk
 *    doesn't know about - so assigning someone to a team is a local DB write once they're a
 *    club member.
 */

/** All members of the caller's active club, for the "assign to team" picker. */
export async function listOrgMembers() {
  const session = await requireOrgAdmin();
  const clerk = await clerkClient();
  const { data } = await clerk.organizations.getOrganizationMembershipList({
    organizationId: session.orgId,
    limit: 100,
  });
  const members = data.map((m) => ({
    userId: m.publicUserData?.userId ?? "",
    name:
      [m.publicUserData?.firstName, m.publicUserData?.lastName].filter(Boolean).join(" ") ||
      m.publicUserData?.identifier ||
      "Unknown",
    email: (m.publicUserData?.identifier ?? "").toLowerCase(),
    role: m.role,
  }));

  await reconcilePendingCoachAssignments(session.orgId, members);

  return members;
}

/**
 * Turns any invite-time team assignments into real `team_coaches` rows for whoever has since
 * accepted their invitation (matched by email against the club's current members), and clears
 * the pending row once applied. Called from `listOrgMembers` so this happens on every admin
 * page load - there's no webhook wired up for "invitation accepted," so this is how it catches
 * up instead.
 */
async function reconcilePendingCoachAssignments(
  orgId: string,
  members: { userId: string; email: string }[]
) {
  if (members.length === 0) return;
  const clubTeams = await db.select({ id: teams.id }).from(teams).where(eq(teams.orgId, orgId));
  if (clubTeams.length === 0) return;
  const teamIds = clubTeams.map((t) => t.id);

  const pending = await db
    .select()
    .from(pendingCoachAssignments)
    .where(inArray(pendingCoachAssignments.teamId, teamIds));
  if (pending.length === 0) return;

  const memberByEmail = new Map(members.filter((m) => m.userId && m.email).map((m) => [m.email, m.userId]));

  for (const p of pending) {
    const userId = memberByEmail.get(p.email);
    if (!userId) continue; // hasn't accepted the invite yet
    await db.insert(teamCoaches).values({ teamId: p.teamId, userId, addedBy: p.invitedBy }).onConflictDoNothing();
    await db.delete(pendingCoachAssignments).where(eq(pendingCoachAssignments.id, p.id));
  }
}

/**
 * Same idea as reconcilePendingCoachAssignments above, but scoped to just the calling user and
 * run right from their own dashboard load - not only when an admin happens to open /admin.
 * Without this, a coach who was assigned a team at invite time saw no teams at all until some
 * admin's next /admin page view reconciled them for real, which could be an arbitrary wait.
 */
export async function reconcileMyPendingAssignments() {
  const session = await requireOrgSession();
  const clerk = await clerkClient();
  const user = await clerk.users.getUser(session.userId);
  const email = user.primaryEmailAddress?.emailAddress?.toLowerCase();
  if (!email) return;

  const clubTeams = await db.select({ id: teams.id }).from(teams).where(eq(teams.orgId, session.orgId));
  if (clubTeams.length === 0) return;
  const teamIds = clubTeams.map((t) => t.id);

  const pending = await db
    .select()
    .from(pendingCoachAssignments)
    .where(and(eq(pendingCoachAssignments.email, email), inArray(pendingCoachAssignments.teamId, teamIds)));
  if (pending.length === 0) return;

  for (const p of pending) {
    await db
      .insert(teamCoaches)
      .values({ teamId: p.teamId, userId: session.userId, addedBy: p.invitedBy })
      .onConflictDoNothing();
    await db.delete(pendingCoachAssignments).where(eq(pendingCoachAssignments.id, p.id));
  }
}

export async function listPendingInvitations() {
  const session = await requireOrgAdmin();
  const clerk = await clerkClient();
  const { data } = await clerk.organizations.getOrganizationInvitationList({
    organizationId: session.orgId,
    status: ["pending"],
    limit: 100,
  });
  return data.map((i) => ({ id: i.id, email: i.emailAddress, role: i.role }));
}

const inviteSchema = z.object({
  email: z.string().trim().email(),
  teamId: z.union([z.string().uuid(), z.literal("")]).optional(),
  role: z.enum(["org:admin", "org:member"]).default("org:member"),
});

/**
 * Adds someone to the club as a regular member (coach) or - if role is set to org:admin - as a
 * club admin from the start, optionally assigning them to one team in the same step.
 *
 * If they already have an account (a *verified* email matching the one typed), they're added to the
 * club right away - nothing to accept, and the club simply appears in their club switcher. Otherwise
 * a Clerk invitation is emailed; since that carries only an email (no user id exists until they
 * accept), the team choice is held in `pending_coach_assignments` and applied for real the next time
 * `listOrgMembers` runs after they join. An existing member's role is changed with updateMemberRole
 * below instead. Ends by sending the admin back to /admin with a message saying exactly what
 * happened, so a mistyped address is noticed straight away.
 */
export async function inviteOrgMember(formData: FormData) {
  const session = await requireOrgAdmin();
  const parsed = inviteSchema.parse({
    email: formData.get("email"),
    teamId: formData.get("teamId") || undefined,
    role: formData.get("role") || "org:member",
  });
  const email = parsed.email.trim().toLowerCase();
  const clerk = await clerkClient();

  // The team must belong to this club - never trust the id the form sent.
  let teamId: string | null = null;
  if (parsed.teamId) {
    const [team] = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, parsed.teamId), eq(teams.orgId, session.orgId)))
      .limit(1);
    if (!team) return notice("error", "That team isn't in your club.");
    teamId = team.id;
  }

  let message: string;
  try {
    const existing = await findVerifiedUserByEmail(email);
    if (existing) {
      const name = [existing.firstName, existing.lastName].filter(Boolean).join(" ") || email;
      const already = await isOrgMember(existing.id, session.orgId);
      if (!already) {
        await clerk.organizations.createOrganizationMembership({
          organizationId: session.orgId,
          userId: existing.id,
          role: parsed.role,
        });
      }
      // Clear any invitation that was already pending for this address, so the list doesn't keep
      // showing them as "pending" now that they're in.
      const pendingInvites = await clerk.organizations.getOrganizationInvitationList({
        organizationId: session.orgId,
        status: ["pending"],
        limit: 100,
      });
      for (const inv of pendingInvites.data.filter((i) => i.emailAddress.toLowerCase() === email)) {
        await clerk.organizations.revokeOrganizationInvitation({
          organizationId: session.orgId,
          invitationId: inv.id,
          requestingUserId: session.userId,
        });
      }
      if (teamId) {
        await db
          .insert(teamCoaches)
          .values({ teamId, userId: existing.id, addedBy: session.userId })
          .onConflictDoNothing();
        await logActivity({ teamId, actorUserId: session.userId, action: "coach_assigned", details: existing.id });
        await broadcastTeamUpdate(teamId, "coaches");
      }
      message = already
        ? `${name} (${email}) is already in your club${teamId ? "; they're now on that team too" : ""}.`
        : `Added ${name} (${email}) to your club - they already had an account, so there's nothing for them to accept. Please check the name is who you meant.`;
    } else {
      await clerk.organizations.createOrganizationInvitation({
        organizationId: session.orgId,
        emailAddress: email,
        role: parsed.role,
        inviterUserId: session.userId,
        // Without this, Clerk sends the invite to its own hosted Account Portal instead of back
        // into the app.
        redirectUrl: `${getAppUrl()}/`,
      });
      if (teamId) {
        await db.insert(pendingCoachAssignments).values({ teamId, email, invitedBy: session.userId });
      }
      const why = await describeAccountForEmail(email).catch(() => "");
      message = `Invitation sent to ${email}, not added directly${why ? ` (${why})` : ""}. They'll need to accept it from the email.`;
    }
  } catch (e) {
    return notice("error", `Couldn't add ${email}: ${clerkErrorMessage(e)}`);
  }

  // This is a club-level (org) action, not scoped to any one team, so there's no `activity_log`
  // row for it - that table is always team-scoped.
  revalidatePath("/admin");
  return notice("ok", message);
}

/** Sends the admin back to /admin with a one-line result to show. */
function notice(kind: "ok" | "error", text: string): never {
  revalidatePath("/admin");
  redirect(`/admin?${kind === "ok" ? "ok" : "error"}=${encodeURIComponent(text)}`);
}

const updateRoleSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["org:admin", "org:member"]),
});

/**
 * Promotes or demotes a club member between Clerk's built-in org:admin and org:member roles
 * (see the authorization model note atop src/lib/auth.ts). Club-level, like inviteOrgMember, so
 * there's no activity_log row for it - that table is always team-scoped.
 */
export async function updateMemberRole(formData: FormData) {
  const session = await requireOrgAdmin();
  const parsed = updateRoleSchema.parse({
    userId: formData.get("userId"),
    role: formData.get("role"),
  });

  if (parsed.userId === session.userId) {
    throw new Error("You can't change your own role.");
  }

  const clerk = await clerkClient();
  await clerk.organizations.updateOrganizationMembership({
    organizationId: session.orgId,
    userId: parsed.userId,
    role: parsed.role,
  });

  revalidatePath("/admin");
}

const removeMemberSchema = z.object({ userId: z.string().min(1) });

/** Removes someone from the club entirely (revokes their Clerk org membership) and drops any
 *  team assignments they had within this club, since they're no longer a member at all. */
export async function removeOrgMember(formData: FormData) {
  const session = await requireOrgAdmin();
  const parsed = removeMemberSchema.parse({ userId: formData.get("userId") });

  if (parsed.userId === session.userId) {
    throw new Error("You can't remove yourself from the club.");
  }

  const clerk = await clerkClient();
  await clerk.organizations.deleteOrganizationMembership({
    organizationId: session.orgId,
    userId: parsed.userId,
  });

  const clubTeams = await db.select({ id: teams.id }).from(teams).where(eq(teams.orgId, session.orgId));
  if (clubTeams.length > 0) {
    await db
      .delete(teamCoaches)
      .where(
        and(
          eq(teamCoaches.userId, parsed.userId),
          inArray(teamCoaches.teamId, clubTeams.map((t) => t.id))
        )
      );
  }

  revalidatePath("/admin");
}

export async function revokeInvitation(formData: FormData) {
  const session = await requireOrgAdmin();
  const invitationId = z.string().min(1).parse(formData.get("invitationId"));
  const clerk = await clerkClient();
  await clerk.organizations.revokeOrganizationInvitation({
    organizationId: session.orgId,
    invitationId,
    requestingUserId: session.userId,
  });
  revalidatePath("/admin");
}

const resendSchema = z.object({
  invitationId: z.string().min(1),
  email: z.string().trim().email(),
  role: z.enum(["org:admin", "org:member"]),
});

/**
 * Sends a pending invitation's email again. Clerk has no "resend" call - a second invitation to
 * an address that already has a pending one is refused - so this swaps the pending invitation for
 * a fresh one to the same address with the same role (the old email's link stops working; the new
 * email's does). Any team picked at invite time is held by email in pending_coach_assignments,
 * which this leaves alone, so the coach still lands on that team after accepting.
 */
export async function resendInvitation(formData: FormData) {
  const session = await requireOrgAdmin();
  const parsed = resendSchema.parse({
    invitationId: formData.get("invitationId"),
    email: formData.get("email"),
    role: formData.get("role") || "org:member",
  });
  const clerk = await clerkClient();
  await clerk.organizations.revokeOrganizationInvitation({
    organizationId: session.orgId,
    invitationId: parsed.invitationId,
    requestingUserId: session.userId,
  });
  const invite = {
    organizationId: session.orgId,
    emailAddress: parsed.email,
    role: parsed.role,
    inviterUserId: session.userId,
    redirectUrl: `${getAppUrl()}/`,
  };
  try {
    await clerk.organizations.createOrganizationInvitation(invite);
  } catch {
    // One more try so a brief hiccup doesn't leave the person with no invitation at all.
    await clerk.organizations.createOrganizationInvitation(invite);
  }
  revalidatePath("/admin");
}

const assignSchema = z.object({ teamId: z.string().uuid(), userId: z.string().min(1) });

export async function assignCoachToTeam(formData: FormData) {
  const parsed = assignSchema.parse({
    teamId: formData.get("teamId"),
    userId: formData.get("userId"),
  });
  const { userId: actorId } = await requireTeamAccess(parsed.teamId);

  await db
    .insert(teamCoaches)
    .values({ teamId: parsed.teamId, userId: parsed.userId, addedBy: actorId })
    .onConflictDoNothing();

  await logActivity({
    teamId: parsed.teamId,
    actorUserId: actorId,
    action: "coach_assigned",
    details: parsed.userId,
  });
  await broadcastTeamUpdate(parsed.teamId, "coaches");

  revalidatePath(`/teams/${parsed.teamId}/settings`);
  revalidatePath("/admin");
}

export async function removeCoachFromTeam(formData: FormData) {
  const parsed = assignSchema.parse({
    teamId: formData.get("teamId"),
    userId: formData.get("userId"),
  });
  const { userId: actorId } = await requireTeamAccess(parsed.teamId);

  await db
    .delete(teamCoaches)
    .where(and(eq(teamCoaches.teamId, parsed.teamId), eq(teamCoaches.userId, parsed.userId)));

  await logActivity({
    teamId: parsed.teamId,
    actorUserId: actorId,
    action: "coach_removed",
    details: parsed.userId,
  });
  await broadcastTeamUpdate(parsed.teamId, "coaches");

  revalidatePath(`/teams/${parsed.teamId}/settings`);
  revalidatePath("/admin");
}

/** Team-level coaches, joined with Clerk profile data, for the team settings screen. */
export async function listTeamCoaches(teamId: string) {
  await requireTeamAccess(teamId);
  const rows = await db.select().from(teamCoaches).where(eq(teamCoaches.teamId, teamId));
  if (rows.length === 0) return [];

  const clerk = await clerkClient();
  const users = await Promise.all(
    rows.map(async (r) => {
      try {
        const u = await clerk.users.getUser(r.userId);
        return {
          userId: r.userId,
          name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.primaryEmailAddress?.emailAddress || r.userId,
          email: u.primaryEmailAddress?.emailAddress ?? "",
        };
      } catch {
        return { userId: r.userId, name: r.userId, email: "" };
      }
    })
  );
  return users;
}
