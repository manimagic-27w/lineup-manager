import "server-only";
import { clerkClient } from "@clerk/nextjs/server";

/**
 * Finds an existing account whose *verified* email address is exactly `email`. An unverified
 * address doesn't count - anyone can type an address onto an account, so only a verified one proves
 * the account really belongs to that inbox. Used to add a coach straight into a club (no invitation
 * to accept) when they already have a login.
 */
export async function findVerifiedUserByEmail(email: string) {
  const clerk = await clerkClient();
  const wanted = email.trim().toLowerCase();
  const found = await clerk.users.getUserList({ emailAddress: [wanted], limit: 5 });
  return (
    found.data.find((u) =>
      u.emailAddresses.some((e) => e.emailAddress.toLowerCase() === wanted && e.verification?.status === "verified"),
    ) ?? null
  );
}

/** True when this user already belongs to the club. */
export async function isOrgMember(userId: string, orgId: string): Promise<boolean> {
  const clerk = await clerkClient();
  const { data } = await clerk.users.getOrganizationMembershipList({ userId, limit: 100 });
  return data.some((m) => m.organization.id === orgId);
}

/** A readable reason out of a Clerk API error. */
export function clerkErrorMessage(e: unknown): string {
  const err = e as { errors?: { longMessage?: string; message?: string }[]; message?: string };
  return err?.errors?.[0]?.longMessage ?? err?.errors?.[0]?.message ?? err?.message ?? "Something went wrong.";
}

/** Why a direct add wasn't possible for an address - used to explain it to the admin instead of guessing. */
export async function describeAccountForEmail(email: string): Promise<string> {
  const clerk = await clerkClient();
  const wanted = email.trim().toLowerCase();
  const found = await clerk.users.getUserList({ emailAddress: [wanted], limit: 5 });
  if (found.data.length === 0) return "no account uses that exact address";
  const statuses = found.data.flatMap((u) =>
    u.emailAddresses.filter((e) => e.emailAddress.toLowerCase() === wanted).map((e) => e.verification?.status ?? "none"),
  );
  return `an account has that address but it isn't marked verified (status: ${statuses.join(", ") || "unknown"})`;
}
