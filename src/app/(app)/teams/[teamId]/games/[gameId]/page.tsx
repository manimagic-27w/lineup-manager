import { notFound } from "next/navigation";
import { getGame, getGameDay, listGames, deleteGame } from "@/actions/games";
import { listTournaments } from "@/actions/tournaments";
import { listSeasons } from "@/actions/seasons";
import { listRoster } from "@/actions/players";
import { requireTeamAccess } from "@/lib/auth";
import { ensureHttpUrl, formatDate } from "@/lib/utils";
import { orderImportSources } from "@/lib/tournament-groups";
import { ImportAvailability } from "@/components/import-availability";
import { AddGuest } from "@/components/add-guest";
import { guestsAvailableForGame } from "@/lib/guests";
import { fieldFormatLabel, formatAllowsSubs } from "@/lib/lineup-slots";
import { AutosaveProvider, SaveBadge } from "@/components/autosave";
import { GameDetailsFields, GameNotesField, GameScoreFields } from "@/components/game-page-fields";
import { SubsToggle } from "@/components/subs-toggle";
import { EXPERIENCE_LEVELS_BY_TEAM_TYPE, TeamType } from "@/lib/db/schema";
import { gameOutcome } from "@/lib/game-record";
import { AvailabilityList } from "@/components/availability-list";
import { LineupBoard } from "@/components/lineup-board";
import { PrintLineupButton } from "@/components/print-lineup-button";
import { SubmitButton } from "@/components/submit-button";
import { TeamRealtime } from "@/components/team-realtime";
import { GameDayCacheWriter } from "@/components/game-day-cache-writer";
import { OfflineBanner } from "@/components/offline-banner";
import { FilmPanel } from "@/components/film-panel";
import { getGameFilmView } from "@/lib/film-storage";
import { teamHasFeature } from "@/lib/features";
import { filmStorageConfigured } from "@/lib/r2";

export default async function GameDayPage({
  params,
}: {
  params: Promise<{ teamId: string; gameId: string }>;
}) {
  const { teamId, gameId } = await params;
  const { team } = await requireTeamAccess(teamId);

  const game = await getGame(teamId, gameId);
  if (!game) notFound();

  const [{ roster, slots }, seasons, tournaments, allGames, guestRoster] = await Promise.all([
    getGameDay(teamId, gameId, game.format, game.subs, game.extraMids),
    listSeasons(teamId),
    listTournaments(teamId),
    listGames(teamId),
    listRoster(teamId, { guests: "only" }),
  ]);
  const tournamentName = game.tournamentId
    ? (tournaments.find((t) => t.id === game.tournamentId)?.name ?? null)
    : null;
  const importOptions = orderImportSources(allGames, game).map((g) => ({
    id: g.id,
    label: `${formatDate(g.date)}${g.opponent ? ` vs ${g.opponent}` : ""}`,
    group:
      game.tournamentId && g.tournamentId === game.tournamentId
        ? `Same tournament${tournamentName ? ` - ${tournamentName}` : ""}`
        : "Other games",
  }));
  const activeRoster = roster.filter((p) => !p.archivedAt);
  // The availability list marks guests with its own divider; everywhere else (lineup dropdowns,
  // the offline copy) the name carries a "(guest)" tag so a coach can tell them apart.
  const displayRoster = activeRoster.map((p) => (p.isGuest ? { ...p, name: `${p.name} (guest)` } : p));
  const guestOptions = guestsAvailableForGame(guestRoster, new Set(roster.map((p) => p.id))).map((g) => ({
    id: g.id,
    name: g.name,
    number: g.number,
    position: g.position,
  }));
  const experienceLevels =
    EXPERIENCE_LEVELS_BY_TEAM_TYPE[team.teamType as TeamType] ?? EXPERIENCE_LEVELS_BY_TEAM_TYPE.travel;
  const outcome = gameOutcome(game);
  const OUTCOME_STYLES = {
    W: "bg-green-100 text-green-800",
    L: "bg-red-100 text-red-800",
    T: "bg-slate-200 text-slate-700",
  } as const;
  const seasonName = game.seasonId ? (seasons.find((s) => s.id === game.seasonId)?.name ?? null) : null;

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-8 sm:px-6">
      <TeamRealtime teamId={teamId} scopes={["availability", "lineup", "games"]} />
      <GameDayCacheWriter
        teamId={teamId}
        gameId={gameId}
        date={game.date}
        opponent={game.opponent}
        seasonName={seasonName}
        format={game.format}
        roster={displayRoster.map((p) => ({
          id: p.id,
          name: p.name,
          number: p.number,
          grade: p.grade,
          experience: p.experience,
          position: p.position,
          status: p.status,
        }))}
        slots={slots}
      />
      <OfflineBanner gameId={gameId} />
      <AutosaveProvider>
      <div className="flex justify-end">
        <SaveBadge />
      </div>

      <section className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-slate-600">
            Final score{tournamentName ? ` · ${tournamentName}` : ""}
          </span>
          {outcome ? (
            <div className="flex items-center gap-2">
              <span className={`rounded-md px-2 py-1 text-sm font-bold ${OUTCOME_STYLES[outcome]}`}>{outcome}</span>
              <span className="text-2xl font-bold tabular-nums text-slate-900">
                {game.ourScore}&ndash;{game.opponentScore}
              </span>
              {game.isFriendly && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                  Friendly &middot; not in record
                </span>
              )}
            </div>
          ) : (
            <span className="text-sm text-slate-500">
              Not entered yet{game.isFriendly ? " (friendly)" : ""}
            </span>
          )}
        </div>
        <GameScoreFields
          teamId={teamId}
          gameId={gameId}
          ourScore={game.ourScore}
          opponentScore={game.opponentScore}
          isFriendly={game.isFriendly}
          opponentName={game.opponent}
        />
      </section>

      <section className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <GameDetailsFields
          teamId={teamId}
          gameId={gameId}
          game={game}
          seasons={seasons.map((x) => ({ id: x.id, name: x.name }))}
          tournaments={tournaments.map((x) => ({ id: x.id, name: x.name }))}
          fieldFormatLabel={fieldFormatLabel(team.gender)}
        />
        {game.filmUrl && (
          <a
            href={ensureHttpUrl(game.filmUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-brand-blue hover:bg-slate-200"
          >
            {game.filmUrl2 ? "Watch film part 1 ↗" : "Watch film ↗"}
          </a>
        )}
        {game.filmUrl2 && (
          <a
            href={ensureHttpUrl(game.filmUrl2)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-brand-blue hover:bg-slate-200"
          >
            {game.filmUrl ? "Watch film part 2 ↗" : "Watch film ↗"}
          </a>
        )}
        <PrintLineupButton href={`/teams/${teamId}/games/${gameId}/print`} />
        <form action={deleteGame}>
          <input type="hidden" name="teamId" value={teamId} />
          <input type="hidden" name="gameId" value={gameId} />
          <SubmitButton variant="danger" pendingLabel="Deleting…">
            Delete game
          </SubmitButton>
        </form>
      </section>

      {(await teamHasFeature(teamId, "game_film")) && (
        <FilmPanel teamId={teamId} gameId={gameId} configured={filmStorageConfigured()} film={await getGameFilmView(teamId, gameId)} />
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] lg:items-start">
        <section>
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Lineup</h2>
          {formatAllowsSubs(game.format) && <SubsToggle teamId={teamId} gameId={gameId} initialOn={game.subs} />}
          <LineupBoard teamId={teamId} gameId={gameId} format={game.format} slots={slots} roster={displayRoster} canEdit />

          <div className="mt-4">
            <GameNotesField teamId={teamId} gameId={gameId} notes={game.notes} />
          </div>
        </section>

        <section className="lg:sticky lg:top-6">
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Availability</h2>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <ImportAvailability teamId={teamId} gameId={gameId} options={importOptions} />
            <AddGuest teamId={teamId} gameId={gameId} guests={guestOptions} experienceLevels={experienceLevels} showGrade={team.teamType !== "travel"} />
            <AvailabilityList teamId={teamId} gameId={gameId} roster={activeRoster} format={game.format} canEdit />
          </div>
        </section>
      </div>
      </AutosaveProvider>
    </div>
  );
}
