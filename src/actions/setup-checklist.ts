"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireTeamAccess } from "@/lib/auth";

const SETUP_COOKIE_PREFIX = "lm-setup-hidden-";

export async function isSetupHidden(teamId: string) {
  return (await cookies()).get(`${SETUP_COOKIE_PREFIX}${teamId}`)?.value === "1";
}

/** "Hide" on the checklist: remembered in this browser, so it doesn't need a database column. */
export async function hideSetupChecklist(formData: FormData) {
  const teamId = z.string().uuid().parse(formData.get("teamId"));
  await requireTeamAccess(teamId);
  (await cookies()).set(`${SETUP_COOKIE_PREFIX}${teamId}`, "1", { maxAge: 60 * 60 * 24 * 365, path: "/", sameSite: "lax" });
  revalidatePath(`/teams/${teamId}`, "layout");
}

export async function showSetupChecklist(formData: FormData) {
  const teamId = z.string().uuid().parse(formData.get("teamId"));
  await requireTeamAccess(teamId);
  (await cookies()).delete(`${SETUP_COOKIE_PREFIX}${teamId}`);
  revalidatePath(`/teams/${teamId}`, "layout");
}
