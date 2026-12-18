import { requireTeamAddOn } from "@/lib/features";
import { loadShotChartData } from "@/lib/shot-chart-data";
import { ShotChartView } from "@/components/shot-chart-view";

// Coaches only: signed in, on this team (or a club admin), and the platform admin has turned on
// Shot location charts for the team. Parents and the stat keeper's link never reach this page.
export default async function ShotChartsPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  await requireTeamAddOn(teamId, "shot_charts");
  const data = await loadShotChartData(teamId);

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-6 sm:px-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Shot charts</h2>
        <p className="mt-1 text-sm text-slate-600">
          Where every shot went, from the stat keeper. Goals are filled circles and other shots are open circles. Switch to shots against us to see where the other team scored on or missed your goalie.
        </p>
      </div>
      <ShotChartView teamId={teamId} games={data.games} shots={data.shots} photos={data.photos} />
    </div>
  );
}
