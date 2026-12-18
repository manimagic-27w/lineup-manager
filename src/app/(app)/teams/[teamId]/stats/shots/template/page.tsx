import Link from "next/link";
import { requireTeamAddOn } from "@/lib/features";
import { ShotGoalSvg } from "@/components/shot-goal-svg";
import { PrintButton } from "@/components/print-button";

// A blank goal sheet that matches the picture in the app, for charting on paper. Print it, mark
// goals as filled circles and other shots as open circles, then attach a photo on the Shot charts page.
export default async function ShotTemplatePage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { team } = await requireTeamAddOn(teamId, "shot_charts");

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/teams/${teamId}/stats/shots`} className="text-sm font-medium text-brand-blue hover:underline">
          &larr; Back to shot charts
        </Link>
        <PrintButton label="Print this sheet" />
      </div>
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-6 print:border-0 print:p-0">
        <h2 className="text-xl font-bold text-slate-900">{team.name} &ndash; shot chart</h2>
        <p className="text-sm text-slate-700">
          Game: ____________________________ &nbsp; Date: ______________ &nbsp; Shooter / goalie: ____________________
        </p>
        <p className="text-sm text-slate-700">
          &#9675; shot (open circle) &nbsp;&nbsp; &#9679; goal (filled circle) &nbsp;&nbsp; Circle the goalie for a shot that hit the goalie. Mark outside the goal for a shot that went wide.
        </p>
        <ShotGoalSvg ariaLabel="Blank goal for charting shots on paper" className="border-slate-500 bg-white" />
        <p className="text-xs text-slate-500">View is from the shooter&apos;s side, looking at the goal.</p>
      </div>
    </div>
  );
}
