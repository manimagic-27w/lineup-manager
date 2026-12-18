import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { shotChartPhotos } from "@/lib/db/schema";
import { checkTeamAccess } from "@/lib/auth";
import { teamHasFeature } from "@/lib/features";

/** A paper shot chart photo. Only a signed-in coach of the team (or a club admin) can open it. */
export async function GET(_req: Request, { params }: { params: Promise<{ teamId: string; photoId: string }> }) {
  const { teamId, photoId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(photoId)) return new NextResponse("Not found", { status: 404 });
  const access = await checkTeamAccess(teamId);
  if (!access || !(await teamHasFeature(teamId, "shot_charts"))) return new NextResponse("Not found", { status: 404 });

  const [photo] = await db
    .select({ mime: shotChartPhotos.mime, data: shotChartPhotos.dataBase64 })
    .from(shotChartPhotos)
    .where(and(eq(shotChartPhotos.id, photoId), eq(shotChartPhotos.teamId, teamId)))
    .limit(1);
  if (!photo) return new NextResponse("Not found", { status: 404 });

  return new NextResponse(Buffer.from(photo.data, "base64"), {
    headers: { "Content-Type": photo.mime, "Cache-Control": "private, max-age=3600" },
  });
}
