import Link from "next/link";
import { listAccessibleTeams } from "@/actions/teams";
import { requireOrgSession } from "@/lib/auth";
import { themeSwatch } from "@/lib/utils";
import { WelcomeTips } from "@/components/welcome-tips";

export default async function DashboardPage() {
  const session = await requireOrgSession();
  const isAdmin = session.has({ role: "org:admin" });
  const teams = await listAccessibleTeams();

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Your teams</h1>
        {isAdmin && (
          <Link
            href="/admin"
            className="rounded-md bg-brand-orange px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-orange-light"
          >
            Manage club
          </Link>
        )}
      </div>

      {teams.length === 0 ? (
        <div className="space-y-6">
          <div className="rounded-lg border-2 border-brand-blue bg-white p-6 text-center sm:p-8">
            {isAdmin ? (
              <>
                <h2 className="text-xl font-semibold text-slate-900">Welcome. Let&rsquo;s set up your first team.</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                  You&rsquo;ll need a team name and your player names. Everything else can wait.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
                  <Link
                    href="/admin#create-team"
                    className="inline-flex rounded-md bg-brand-orange px-5 py-3 text-base font-semibold text-white hover:bg-brand-orange-light"
                  >
                    Create your first team
                  </Link>
                  <Link href="/welcome" className="text-sm text-slate-700 underline hover:text-slate-900">
                    Read the quick tour first
                  </Link>
                </div>
                <p className="mt-4 text-xs text-slate-600">
                  Coaching with a club? Ask your club admin to add you, and your team will appear here.
                </p>
              </>
            ) : (
              <p className="text-slate-700">
                You haven&rsquo;t been assigned to a team yet. Ask a club admin to add you as a coach, and your team will appear here.
              </p>
            )}
          </div>
          <WelcomeTips isAdmin={isAdmin} />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {teams.map((team) => (
            <li key={team.id}>
              <Link
                href={`/teams/${team.id}`}
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <span
                  className="h-10 w-10 shrink-0 rounded-full"
                  style={{ backgroundColor: themeSwatch(team.theme) }}
                  aria-hidden
                />
                <span className="font-medium text-slate-900">{team.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
