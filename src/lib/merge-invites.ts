import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { currentUser, clerkClient } from "@clerk/nextjs/server";
import { db } from "./db";
import { mergeInvites } from "./db/schema";

export type PendingMerge = { id: string; clubOrgId: string; clubName: string };

/** Open merge invitations addressed to the signed-in user's verified email addresses, newest first. */
export async function getPendingMergeInvites(): Promise<PendingMerge[]> {
  const user = await currentUser();
  const emails = (user?.emailAddresses ?? [])
    .filter((e) => e.verification?.status === "verified")
    .map((e) => e.emailAddress.toLowerCase());
  if (emails.length === 0) return [];
  const rows = await db
    .select()
    .from(mergeInvites)
    .where(and(inArray(mergeInvites.email, emails), eq(mergeInvites.status, "pending")))
    .orderBy(desc(mergeInvites.createdAt));
  if (rows.length === 0) return [];
  const clerk = await clerkClient();
  const out: PendingMerge[] = [];
  for (const r of rows) {
    try {
      const org = await clerk.organizations.getOrganization({ organizationId: r.clubOrgId });
      out.push({ id: r.id, clubOrgId: r.clubOrgId, clubName: org.name });
    } catch {
      // The club no longer exists - skip it.
    }
  }
  return out;
}
