import Link from "next/link";
import { listRoster } from "@/actions/players";
import { requireTeamAccess } from "@/lib/auth";
import { PrintButton } from "@/components/print-button";
import { printLayout, sortForPrint } from "@/lib/roster-print";

/**
 * A big-print roster that fills one page - readable on paper from across a sideline or on a phone
 * screen. The core, active roster only (no guests or archived players), by jersey number. Sizes are
 * set from the page's own height (container query units), so names grow to fill whatever space the
 * number of players leaves. As with the lineup sheet, the app header and nav hide on print.
 */
export default async function RosterPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ pos?: string }>;
}) {
  const { teamId } = await params;
  const { pos } = await searchParams;
  const { team } = await requireTeamAccess(teamId);
  const showPositions = pos !== "0";

  const players = sortForPrint(await listRoster(teamId));
  const { columns, rows } = printLayout(players.length);
  // The text height is a share of each row's height; the width cap keeps long names on the page.
  const nameSize = `min(${(0.5 / rows) * 100}cqh, ${columns === 1 ? 7.5 : columns === 2 ? 4.4 : 3}cqw)`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6 print:max-w-none print:gap-3 print:px-0 print:py-0">
      <style>{"@page { size: portrait; margin: 0.5in; }"}</style>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <Link href={`/teams/${teamId}/roster`} className="font-medium text-brand-blue hover:underline">
            &larr; Back to roster
          </Link>
          <Link href={showPositions ? `/teams/${teamId}/roster/print?pos=0` : `/teams/${teamId}/roster/print`} className="font-medium text-brand-blue hover:underline">
            {showPositions ? "Hide positions" : "Show positions"}
          </Link>
        </div>
        <PrintButton />
      </div>

      <header className="flex items-baseline justify-between gap-4 border-b-2 border-slate-800 pb-2">
        <h1 className="text-3xl font-bold text-slate-900 print:text-4xl">{team.name}</h1>
        <p className="text-lg font-semibold uppercase tracking-wide text-slate-600">Roster</p>
      </header>

      {players.length === 0 ? (
        <p className="text-slate-500">No players on the roster yet.</p>
      ) : (
        <div className="min-h-[30rem] flex-1 [container-type:size] h-[calc(100svh-12rem)] print:h-[8.9in] print:flex-none" style={{ containerType: "size" }}>
          <ol
            className="grid h-full list-none gap-x-[3cqw] p-0"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              gridAutoFlow: "column",
              fontSize: nameSize,
            }}
          >
            {players.map((p) => (
              <li key={p.id} className="flex min-w-0 items-center gap-[0.5em] border-b border-slate-300 leading-[1.05]">
                <span className="w-[1.9em] shrink-0 text-right font-extrabold tabular-nums text-slate-900">{p.number ? `#${p.number}` : ""}</span>
                <span className="min-w-0 flex-1 break-words font-semibold text-slate-900">{p.name}</span>
                {showPositions && p.position && <span className="shrink-0 text-[0.45em] font-medium uppercase tracking-wide text-slate-500">{p.position}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
