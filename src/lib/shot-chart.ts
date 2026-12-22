/**
 * Shot location charts: where each shot went, picked on a picture of the goal.
 *
 * A location is two numbers measured from the goal frame as seen by the shooter: x runs from the
 * left post (0) to the right post (1), y from the crossbar (0) down to the ground (1). A shot
 * that missed the frame has x or y outside 0-1 (wide, high, off the post). The picture shows the
 * frame with a margin around it, and a stick-figure goalie in the middle.
 */

/** The area the picture covers, in goal-frame units (so the frame itself is 0,0 to 1,1). */
export const SHOT_VIEW = { x: -0.9, y: -0.7, w: 2.8, h: 2.0 } as const;

/** The part of the picture where a tap means "it hit the goalie" - the goalie and the stick he or she holds. */
export const GOALIE_BOX = { x0: 0.1, x1: 0.82, y0: 0.03, y1: 0.97 } as const;

/** Keeper plays that ask for a location. "Shot Wide (opp.)" is for the other team's misses. */
export const LOCATION_KINDS = ["goal", "shot", "goal_allowed", "goalie_save", "opp_shot_wide"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export type ShotSide = "us" | "them";
export type ShotOutcome = "goal" | "on_goal" | "off";

export function asksForLocation(kind: string): kind is LocationKind {
  return (LOCATION_KINDS as readonly string[]).includes(kind);
}

/** Whose shot it was: ours (we shot at their goal) or theirs (they shot at our goalie). */
export function shotSideForKind(kind: string): ShotSide | null {
  if (kind === "goal" || kind === "shot") return "us";
  if (kind === "goal_allowed" || kind === "goalie_save" || kind === "opp_shot_wide") return "them";
  return null;
}

/** True for a number inside the picture. */
export function validShot(x: unknown, y: unknown): x is number {
  return (
    typeof x === "number" &&
    typeof y === "number" &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= SHOT_VIEW.x &&
    x <= SHOT_VIEW.x + SHOT_VIEW.w &&
    y >= SHOT_VIEW.y &&
    y <= SHOT_VIEW.y + SHOT_VIEW.h
  );
}

export function insideFrame(x: number, y: number): boolean {
  return x >= 0 && x <= 1 && y >= 0 && y <= 1;
}

export function onGoalieFigure(x: number, y: number): boolean {
  return x >= GOALIE_BOX.x0 && x <= GOALIE_BOX.x1 && y >= GOALIE_BOX.y0 && y <= GOALIE_BOX.y1;
}

/** Rounds to 3 decimals so a saved location stays small. */
export function roundShot(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * What a located play was: a goal (ours or allowed), a shot on goal that was saved or hit the
 * goalie, or a shot that missed the frame.
 */
export function outcomeOf(kind: string, x: number, y: number, onGoalie: boolean): ShotOutcome {
  if (kind === "goal" || kind === "goal_allowed") return "goal";
  if (kind === "opp_shot_wide") return "off";
  if (kind === "goalie_save" || onGoalie) return "on_goal";
  return insideFrame(x, y) ? "on_goal" : "off";
}

export type ShotPoint = { kind: string; x: number; y: number; onGoalie: boolean };

export type ShotSummary = {
  shots: number;
  goals: number;
  onGoal: number;
  off: number;
  hitGoalie: number;
};

export function summarizeShots(points: ShotPoint[]): ShotSummary {
  const out: ShotSummary = { shots: 0, goals: 0, onGoal: 0, off: 0, hitGoalie: 0 };
  for (const p of points) {
    const o = outcomeOf(p.kind, p.x, p.y, p.onGoalie);
    out.shots++;
    if (o === "goal") out.goals++;
    else if (o === "on_goal") out.onGoal++;
    else out.off++;
    if (p.onGoalie && o !== "goal") out.hitGoalie++;
  }
  return out;
}

/** Which of two sides a chart shows, with the words used on screen. */
export const SIDE_LABELS: Record<ShotSide, { title: string; short: string; who: string }> = {
  us: { title: "Our shots", short: "Our shots", who: "Shooter" },
  them: { title: "Shots against us", short: "Shots against", who: "Goalie" },
};
