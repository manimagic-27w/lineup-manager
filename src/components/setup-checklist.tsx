import Link from "next/link";
import { and, count, eq, asc } from "drizzle-orm";
import { db } from "@/lib/db";
import { games, lineupSlots, players } from "@/lib/db/schema";
import { buildSetupSteps, nextStepKey, setupComplete, type SetupCounts } from "@/lib/setup-steps";
import { hideSetupChecklist, isSetupHidden } from "@/actions/setup-checklist";
import { cn } from "@/lib/utils";

async function setupCounts(teamId: string): Promise<SetupCounts> {
  const [[p], [g], [l], [first]] = await Promise.all([
    db.select({ n: count() }).from(players).where(and(eq(players.teamId, teamId), eq(players.isGuest, false))),
    db.select({ n: count() }).from(games).where(eq(games.teamId, teamId)),
    db.select({ n: count() }).from(lineupSlots).innerJoin(games, eq(lineupSlots.gameId, games.id)).where(eq(games.teamId, teamId)),
    db.select({ id: games.id }).from(games).where(eq(games.teamId, teamId)).orderBy(asc(games.date)).limit(1),
  ]);
  return { players: p?.n ?? 0, games: g?.n ?? 0, lineups: l?.n ?? 0, firstGameId: first?.id ?? null };
}

/**
 * The first-run checklist, shown at the top of Roster and Games until the team has players, a game
 * and a lineup (or the coach hides it). Steps tick themselves off from the data - nobody presses "done".
 */
export async function SetupChecklist({ teamId, teamName }: { teamId: string; teamName: string }) {
  if (await isSetupHidden(teamId)) return null;
  const counts = await setupCounts(teamId);
  const steps = buildSetupSteps(teamName, counts);
  if (setupComplete(steps)) return null;
  const next = nextStepKey(steps, counts);
  const doneCount = steps.filter((s) => s.done).length;
  const base = `/teams/${teamId}`;

  return (
    <section aria-labelledby="setup-title" className="rounded-lg border-2 border-brand-blue bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="setup-title" className="text-lg font-semibold text-slate-900">
            Get {teamName} ready for game day
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">About 5 minutes. You can leave and come back.</p>
        </div>
        <form action={hideSetupChecklist}>
          <input type="hidden" name="teamId" value={teamId} />
          <button type="submit" className="whitespace-nowrap text-sm text-slate-600 underline hover:text-slate-900">
            Hide
          </button>
        </form>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div className="h-2 flex-1 rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} aria-label="Setup progress">
          <div className="h-2 rounded-full bg-emerald-700" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
        <span className="text-sm font-semibold text-slate-800">
          {doneCount} of {steps.length} done
        </span>
      </div>

      <ol className="mt-2">
        {steps.map((step, i) => {
          const isNext = step.key === next;
          return (
            <li key={step.key} className="flex items-center gap-3 border-t border-slate-200 py-3 first:border-t-0">
              {step.done ? (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white" aria-hidden>
                  ✓
                </span>
              ) : (
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold",
                    isNext ? "border-brand-orange text-brand-orange" : "border-slate-400 text-slate-600",
                  )}
                  aria-hidden
                >
                  {i + 1}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className={cn("text-[15px] font-semibold", step.done ? "text-slate-600 line-through" : "text-slate-900")}>
                  {step.title}
                  {step.done && <span className="sr-only"> (done)</span>}
                </p>
                <p className="text-sm text-slate-600">{step.hint}</p>
              </div>
              {step.done ? (
                <span className="text-sm font-semibold text-emerald-800">Done</span>
              ) : (
                <Link
                  href={`${base}${step.path}`}
                  className={cn(
                    "whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold",
                    isNext ? "bg-brand-orange text-white hover:bg-brand-orange-light" : "bg-slate-100 text-slate-900 hover:bg-slate-200",
                  )}
                >
                  {step.button}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
