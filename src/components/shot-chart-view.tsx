"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ShotGoalSvg, type ShotDot } from "@/components/shot-goal-svg";
import { ShotPhotos } from "@/components/shot-photos";
import { SIDE_LABELS, outcomeOf, summarizeShots, type ShotSide } from "@/lib/shot-chart";
import type { LocatedShot, ShotGameInfo, ShotPhotoInfo } from "@/lib/shot-chart-data";
import { cn, formatDate } from "@/lib/utils";

const COLORS: Record<ShotSide, string> = { us: "#1d4ed8", them: "#dc2626" };

/**
 * The coach-only Shot charts screen: pick whose shots (ours, or shots against us), which game and
 * player, and see every located shot on the goal picture. Goals are filled circles; all other
 * shots are open circles. Photos of paper charts sit underneath.
 */
export function ShotChartView({
  teamId,
  games,
  shots,
  photos,
}: {
  teamId: string;
  games: ShotGameInfo[];
  shots: LocatedShot[];
  photos: ShotPhotoInfo[];
}) {
  const [side, setSide] = useState<ShotSide>("us");
  const [gameId, setGameId] = useState("all");
  const [playerKey, setPlayerKey] = useState("all");
  const [type, setType] = useState<"all" | "goals" | "shots">("all");

  const gameLabel = useMemo(() => new Map(games.map((g) => [g.id, `${formatDate(g.date)}${g.opponent ? ` vs ${g.opponent}` : ""}`])), [games]);

  const onSide = useMemo(() => shots.filter((s) => s.side === side && (gameId === "all" || s.gameId === gameId)), [shots, side, gameId]);
  const players = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of onSide) m.set(s.playerId ?? `name:${s.playerName}`, s.playerName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [onSide]);
  const effectivePlayer = playerKey === "all" || players.some(([k]) => k === playerKey) ? playerKey : "all";

  const shown = useMemo(
    () =>
      onSide.filter((s) => {
        if (effectivePlayer !== "all" && (s.playerId ?? `name:${s.playerName}`) !== effectivePlayer) return false;
        const goal = outcomeOf(s.kind, s.x, s.y, s.onGoalie) === "goal";
        if (type === "goals") return goal;
        if (type === "shots") return !goal;
        return true;
      }),
    [onSide, effectivePlayer, type],
  );

  const summary = useMemo(() => summarizeShots(shown), [shown]);
  const dots: ShotDot[] = shown.map((s) => ({
    id: s.id,
    x: s.x,
    y: s.y,
    filled: outcomeOf(s.kind, s.x, s.y, s.onGoalie) === "goal",
    color: COLORS[side],
    label: `${s.playerName}${gameId === "all" ? ` - ${gameLabel.get(s.gameId) ?? ""}` : ""}`,
  }));

  const coverage = games.filter((g) => gameId === "all" || g.id === gameId);
  const located = coverage.reduce((n, g) => n + g.located, 0);
  const logged = coverage.reduce((n, g) => n + g.logged, 0);

  const selectCls = "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Whose shots">
            {(["us", "them"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSide(s);
                  setPlayerKey("all");
                }}
                aria-pressed={side === s}
                className={cn("px-3 py-1.5 text-sm font-medium", side === s ? "bg-slate-900 text-white" : "bg-white text-slate-700 hover:bg-slate-50")}
              >
                {SIDE_LABELS[s].title}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Game
            <select value={gameId} onChange={(e) => setGameId(e.target.value)} className={selectCls}>
              <option value="all">All games</option>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {gameLabel.get(g.id)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            {SIDE_LABELS[side].who}
            <select value={effectivePlayer} onChange={(e) => setPlayerKey(e.target.value)} className={selectCls}>
              <option value="all">Everyone</option>
              {players.map(([k, name]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Show
            <select value={type} onChange={(e) => setType(e.target.value as "all" | "goals" | "shots")} className={selectCls}>
              <option value="all">Goals and shots</option>
              <option value="goals">Goals only</option>
              <option value="shots">Shots only (no goals)</option>
            </select>
          </label>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
          <ShotGoalSvg dots={dots} ariaLabel={`${SIDE_LABELS[side].title}: ${shown.length} shots on the goal picture`} />
          <div className="space-y-3 text-sm text-slate-700">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <svg width="14" height="14" aria-hidden="true">
                  <circle cx="7" cy="7" r="5" fill={COLORS[side]} stroke={COLORS[side]} strokeWidth="2" />
                </svg>
                Goal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg width="14" height="14" aria-hidden="true">
                  <circle cx="7" cy="7" r="5" fill="white" stroke={COLORS[side]} strokeWidth="2" />
                </svg>
                Shot
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
              <dt className="text-slate-500">Marked</dt>
              <dd className="font-semibold text-slate-900">{summary.shots}</dd>
              <dt className="text-slate-500">Goals</dt>
              <dd className="font-semibold text-slate-900">{summary.goals}</dd>
              <dt className="text-slate-500">Saved / on goal</dt>
              <dd className="font-semibold text-slate-900">{summary.onGoal}</dd>
              <dt className="text-slate-500">Hit the goalie</dt>
              <dd className="font-semibold text-slate-900">{summary.hitGoalie}</dd>
              <dt className="text-slate-500">Missed the goal</dt>
              <dd className="font-semibold text-slate-900">{summary.off}</dd>
            </dl>
            <p className="text-xs text-slate-500">
              {located} of {logged} logged shots (both sides) have a location. The view is from the shooter&apos;s side, looking at the goal.
            </p>
            {shown.length === 0 && (
              <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Nothing to show yet. Locations come from the stat keeper (tap where each shot went), or attach a photo of a paper chart below.
              </p>
            )}
          </div>
        </div>
      </section>

      <ShotPhotos teamId={teamId} games={games} photos={photos} gameId={gameId} gameLabel={gameLabel} />

      <p className="text-sm text-slate-600">
        Charting on paper?{" "}
        <Link href={`/teams/${teamId}/stats/shots/template`} className="font-medium text-brand-blue hover:underline">
          Print a blank goal sheet
        </Link>{" "}
        that matches this picture.
      </p>
    </div>
  );
}
