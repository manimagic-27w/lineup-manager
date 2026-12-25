/** The four first-run steps for a new team, worked out from what already exists. */

export type SetupCounts = { players: number; games: number; lineups: number; firstGameId: string | null };

export type SetupStep = {
  key: "team" | "players" | "game" | "lineup";
  title: string;
  hint: string;
  button: string;
  /** Where the button goes, relative to the team (e.g. "/roster#add-player"). */
  path: string;
  done: boolean;
};

/** A lineup is only worth asking for once there are enough players and a game. */
export const MIN_PLAYERS_FOR_LINEUP = 6;

export function buildSetupSteps(teamName: string, c: SetupCounts): SetupStep[] {
  const lineupReady = c.games > 0 && c.players >= MIN_PLAYERS_FOR_LINEUP;
  return [
    { key: "team", title: "Create your team", hint: teamName, button: "", path: "", done: true },
    {
      key: "players",
      title: "Add your players",
      hint: "Type names, or import a list from a spreadsheet",
      button: "Add players",
      path: "/roster#add-player",
      done: c.players > 0,
    },
    {
      key: "game",
      title: "Add your first game",
      hint: "A date and an opponent is all you need",
      button: "Add a game",
      path: "/games#schedule-game",
      done: c.games > 0,
    },
    {
      key: "lineup",
      title: "Build a lineup",
      hint: lineupReady ? "Set availability, then fill the lineup" : `Needs a game and at least ${MIN_PLAYERS_FOR_LINEUP} players`,
      button: "Open lineup",
      path: c.firstGameId ? `/games/${c.firstGameId}` : "/games",
      done: c.lineups > 0,
    },
  ];
}

/** The step to highlight: the first one that isn't done yet and can be started. */
export function nextStepKey(steps: SetupStep[], c: SetupCounts): SetupStep["key"] | null {
  for (const s of steps) {
    if (s.done) continue;
    if (s.key === "lineup" && !(c.games > 0 && c.players >= MIN_PLAYERS_FOR_LINEUP)) continue;
    return s.key;
  }
  return null;
}

export function setupComplete(steps: SetupStep[]) {
  return steps.every((s) => s.done);
}
