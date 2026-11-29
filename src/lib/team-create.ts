import "server-only";
import { db } from "./db";
import { teams, teamCoaches } from "./db/schema";
import { logActivity } from "./activity";

/** Creates a team in a club and makes `userId` one of its coaches (so they see it straight away). */
export async function insertTeamWithCoach(opts: {
  orgId: string;
  userId: string;
  name: string;
  theme?: string;
  teamType?: string;
}) {
  const [team] = await db
    .insert(teams)
    .values({
      orgId: opts.orgId,
      name: opts.name,
      theme: opts.theme ?? "green",
      teamType: opts.teamType ?? "travel",
      createdBy: opts.userId,
    })
    .returning();
  await db.insert(teamCoaches).values({ teamId: team.id, userId: opts.userId, addedBy: opts.userId });
  await logActivity({ teamId: team.id, actorUserId: opts.userId, action: "team_created", details: team.name });
  return team;
}
