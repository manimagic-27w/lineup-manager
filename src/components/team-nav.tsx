"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type Tab = { key: string; href: string; label: string; active: boolean; icon: React.ReactNode };

const icon = (paths: React.ReactNode) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);

const ICONS = {
  roster: icon(
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6" />
      <path d="M16 4.5a3.5 3.5 0 010 7M18 14.5c2.2.6 3.5 2.5 3.5 5.5" />
    </>,
  ),
  games: icon(
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>,
  ),
  stats: icon(<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />),
  practice: icon(<path d="M13 2L4 14h7l-1 8 9-12h-7z" />),
  team: icon(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
    </>,
  ),
};

/** Which tab a path belongs to. Practice (practices + training) and Team Data (settings, history, activity) hold several pages. */
export function teamTabs(teamId: string, pathname: string, showPractices: boolean): Tab[] {
  const base = `/teams/${teamId}`;
  const on = (...parts: string[]) => parts.some((p) => pathname.startsWith(`${base}/${p}`));
  return [
    { key: "roster", href: `${base}/roster`, label: "Roster", active: on("roster"), icon: ICONS.roster },
    { key: "games", href: `${base}/games`, label: "Games", active: on("games"), icon: ICONS.games },
    { key: "stats", href: `${base}/stats`, label: "Stats", active: on("stats"), icon: ICONS.stats },
    {
      key: "practice",
      href: showPractices ? `${base}/practices` : `${base}/training`,
      label: showPractices ? "Practice" : "Training",
      active: on("practices", "training"),
      icon: ICONS.practice,
    },
    { key: "team", href: `${base}/settings`, label: "Team Data", active: on("settings", "history", "activity"), icon: ICONS.team },
  ];
}

/**
 * Five tabs across the top on a computer; the same five as a bar along the bottom of a phone
 * (coaches use this app courtside, so the controls sit under the thumb).
 */
export function TeamNav({ teamId, showPractices = false }: { teamId: string; showPractices?: boolean }) {
  const pathname = usePathname();
  const tabs = teamTabs(teamId, pathname, showPractices);

  return (
    <>
      <nav className="mt-3 hidden gap-5 text-sm sm:flex" aria-label="Team sections">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={tab.active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 pb-2 font-medium",
              tab.active ? "border-brand-orange text-brand-orange" : "border-transparent text-slate-500 hover:text-brand-blue",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <nav
        aria-label="Team sections"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-300 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden print:hidden"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={tab.active ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold",
              tab.active ? "text-brand-orange" : "text-slate-600",
            )}
          >
            {tab.icon}
            {tab.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

/** The second row for tabs that hold more than one page (Practice and Team Data). */
export function TeamSubnav({ teamId, showPractices = false }: { teamId: string; showPractices?: boolean }) {
  const pathname = usePathname();
  const base = `/teams/${teamId}`;
  const starts = (part: string) => pathname.startsWith(`${base}/${part}`);

  let items: { href: string; label: string; active: boolean }[] = [];
  if (showPractices && (starts("practices") || starts("training"))) {
    items = [
      { href: `${base}/practices`, label: "Practices", active: starts("practices") },
      { href: `${base}/training`, label: "Training", active: starts("training") },
    ];
  } else if (starts("settings") || starts("history") || starts("activity")) {
    items = [
      { href: `${base}/settings`, label: "Settings", active: starts("settings") },
      { href: `${base}/history`, label: "History", active: starts("history") },
      { href: `${base}/activity`, label: "Activity", active: starts("activity") },
    ];
  }
  if (items.length === 0) return null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-2 px-4 pt-6 sm:px-6 print:hidden">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm font-medium",
            t.active ? "border-brand-orange bg-brand-orange text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400",
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
