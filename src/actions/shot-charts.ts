"use server";

import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { shotChartPhotos } from "@/lib/db/schema";
import { requireTeamAddOn } from "@/lib/features";

/** Removes a photo of a paper shot chart. Coaches (and club admins) of a team with Shot charts on only. */
export async function deleteShotPhoto(teamId: string, photoId: string): Promise<{ ok: boolean; error?: string }> {
  const ids = z.object({ teamId: z.string().uuid(), photoId: z.string().uuid() }).safeParse({ teamId, photoId });
  if (!ids.success) return { ok: false, error: "That photo wasn't found." };
  await requireTeamAddOn(ids.data.teamId, "shot_charts");
  await db.delete(shotChartPhotos).where(and(eq(shotChartPhotos.id, ids.data.photoId), eq(shotChartPhotos.teamId, ids.data.teamId)));
  revalidatePath(`/teams/${ids.data.teamId}/stats/shots`);
  return { ok: true };
}
