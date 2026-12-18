import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { games, shotChartPhotos } from "@/lib/db/schema";
import { checkTeamAccess } from "@/lib/auth";
import { teamHasFeature } from "@/lib/features";
import { getOrgAccess } from "@/lib/billing";
import { revalidatePath } from "next/cache";

// Photos of a paper shot chart. The browser shrinks the picture first (a phone photo is several
// megabytes), so this only has to take a small JPEG. Coaches of a team that has Shot charts only.
const MAX_BYTES = 1_500_000;
const MAX_PER_GAME = 20;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: NextRequest, { params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const access = await checkTeamAccess(teamId);
  if (!access) return NextResponse.json({ error: "Sign in again to upload." }, { status: 401 });
  if (!(await teamHasFeature(teamId, "shot_charts"))) return NextResponse.json({ error: "Shot charts aren't turned on for this team." }, { status: 403 });
  if ((await getOrgAccess(access.orgId)) !== "full") return NextResponse.json({ error: "Your plan is read-only right now. Renew it to add photos." }, { status: 402 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "That upload didn't come through." }, { status: 400 });
  }
  const gameId = String(form.get("gameId") ?? "");
  const side = form.get("side") === "them" ? "them" : "us";
  const note = String(form.get("note") ?? "").trim().slice(0, 200);
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a photo." }, { status: 400 });
  if (!TYPES.has(file.type)) return NextResponse.json({ error: "Use a JPEG, PNG or WebP picture." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "That picture is too large even after shrinking. Try a smaller one." }, { status: 413 });
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Pick the game." }, { status: 400 });

  const [game] = await db.select({ id: games.id }).from(games).where(and(eq(games.id, gameId), eq(games.teamId, teamId))).limit(1);
  if (!game) return NextResponse.json({ error: "That game wasn't found." }, { status: 404 });
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(shotChartPhotos).where(eq(shotChartPhotos.gameId, gameId));
  if (n >= MAX_PER_GAME) return NextResponse.json({ error: "This game already has the most photos allowed. Delete one first." }, { status: 409 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const [row] = await db
    .insert(shotChartPhotos)
    .values({ teamId, gameId, side, note, mime: file.type, bytes: bytes.length, dataBase64: bytes.toString("base64"), createdBy: access.userId })
    .returning({ id: shotChartPhotos.id });
  revalidatePath(`/teams/${teamId}/stats/shots`);
  return NextResponse.json({ ok: true, id: row.id });
}
