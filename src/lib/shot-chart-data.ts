import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { gameEvents, games, shotChartPhotos } from "@/lib/db/schema";
import { LOCATION_KINDS, shotSideForKind, type ShotSide } from "@/lib/shot-chart";

export type LocatedShot = {
  id: string;
  gameId: string;
  kind: string;
  side: ShotSide;
  x: number;
  y: number;
  onGoalie: boolean;
  playerId: string | null;
  playerName: string;
};

export type ShotGameInfo = { id: string; date: string; opponent: string | null; located: number; logged: number };

export type ShotPhotoInfo = { id: string; gameId: string; side: string; note: string; createdAt: string; bytes: number };

/** Everything the Shot charts page shows for one team: located shots, per-game coverage and photos. */
export async function loadShotChartData(teamId: string) {
  const teamGames = await db
    .select({ id: games.id, date: games.date, opponent: games.opponent })
    .from(games)
    .where(eq(games.teamId, teamId))
    .orderBy(desc(games.date));
  const gameIds = teamGames.map((g) => g.id);
  if (gameIds.length === 0) return { games: [] as ShotGameInfo[], shots: [] as LocatedShot[], photos: [] as ShotPhotoInfo[] };

  const events = await db
    .select({
      id: gameEvents.id,
      gameId: gameEvents.gameId,
      kind: gameEvents.kind,
      x: gameEvents.shotX,
      y: gameEvents.shotY,
      onGoalie: gameEvents.onGoalie,
      playerId: gameEvents.playerId,
      playerName: gameEvents.playerName,
    })
    .from(gameEvents)
    .where(and(inArray(gameEvents.gameId, gameIds), inArray(gameEvents.kind, [...LOCATION_KINDS])))
    .orderBy(asc(gameEvents.seq));

  const shots: LocatedShot[] = [];
  const logged = new Map<string, number>();
  const located = new Map<string, number>();
  for (const e of events) {
    const side = shotSideForKind(e.kind);
    if (!side) continue;
    logged.set(e.gameId, (logged.get(e.gameId) ?? 0) + 1);
    if (e.x === null || e.y === null) continue;
    located.set(e.gameId, (located.get(e.gameId) ?? 0) + 1);
    shots.push({ id: e.id, gameId: e.gameId, kind: e.kind, side, x: e.x, y: e.y, onGoalie: e.onGoalie, playerId: e.playerId, playerName: e.playerName });
  }

  const photoRows = await db
    .select({ id: shotChartPhotos.id, gameId: shotChartPhotos.gameId, side: shotChartPhotos.side, note: shotChartPhotos.note, createdAt: shotChartPhotos.createdAt, bytes: shotChartPhotos.bytes })
    .from(shotChartPhotos)
    .where(eq(shotChartPhotos.teamId, teamId))
    .orderBy(desc(shotChartPhotos.createdAt));

  return {
    games: teamGames.map((g) => ({ ...g, located: located.get(g.id) ?? 0, logged: logged.get(g.id) ?? 0 })),
    shots,
    photos: photoRows.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
  };
}
