import { describe, expect, it } from "vitest";
import { buildSetupSteps, nextStepKey, setupComplete } from "./setup-steps";

const empty = { players: 0, games: 0, lineups: 0, firstGameId: null };

describe("setup steps", () => {
  it("starts with only the team step done and players next", () => {
    const steps = buildSetupSteps("Bandits Green", empty);
    expect(steps.map((s) => s.done)).toEqual([true, false, false, false]);
    expect(nextStepKey(steps, empty)).toBe("players");
    expect(setupComplete(steps)).toBe(false);
  });

  it("moves on as data appears", () => {
    const c = { players: 10, games: 0, lineups: 0, firstGameId: null };
    expect(nextStepKey(buildSetupSteps("T", c), c)).toBe("game");
    const c2 = { players: 10, games: 1, lineups: 0, firstGameId: "g1" };
    const steps = buildSetupSteps("T", c2);
    expect(nextStepKey(steps, c2)).toBe("lineup");
    expect(steps[3].path).toBe("/games/g1");
  });

  it("does not ask for a lineup before there are enough players", () => {
    const c = { players: 3, games: 1, lineups: 0, firstGameId: "g1" };
    const steps = buildSetupSteps("T", c);
    expect(nextStepKey(steps, c)).toBeNull();
    expect(steps[3].hint).toContain("at least 6");
  });

  it("is complete when a lineup exists", () => {
    const c = { players: 12, games: 2, lineups: 5, firstGameId: "g1" };
    expect(setupComplete(buildSetupSteps("T", c))).toBe(true);
  });
});
