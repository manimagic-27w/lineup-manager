import { StatsSubnav } from "@/components/stats-subnav";
import { teamHasFeature } from "@/lib/features";

export default async function StatsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const shotCharts = await teamHasFeature(teamId, "shot_charts");
  return (
    <>
      <StatsSubnav teamId={teamId} shotCharts={shotCharts} />
      {children}
    </>
  );
}
