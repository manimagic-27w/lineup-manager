import { describe, expect, it } from "vitest";
import { asksForLocation, insideFrame, onGoalieFigure, outcomeOf, roundShot, shotSideForKind, summarizeShots, validShot } from "./shot-chart";

describe("shot chart geometry", () => {
  it("knows whose shot a play was", () => {
    expect(shotSideForKind("goal")).toBe("us");
    expect(shotSideForKind("shot")).toBe("us");
    expect(shotSideForKind("goal_allowed")).toBe("them");
    expect(shotSideForKind("goalie_save")).toBe("them");
    expect(shotSideForKind("opp_shot_wide")).toBe("them");
    expect(shotSideForKind("ground_ball")).toBeNull();
  });

  it("only asks for a location on shooting plays", () => {
    expect(asksForLocation("goal")).toBe(true);
    expect(asksForLocation("assist")).toBe(false);
    expect(asksForLocation("turnover")).toBe(false);
  });

  it("tells inside the frame from outside", () => {
    expect(insideFrame(0.5, 0.5)).toBe(true);
    expect(insideFrame(0, 1)).toBe(true);
    expect(insideFrame(-0.1, 0.5)).toBe(false);
    expect(insideFrame(0.5, 1.2)).toBe(false);
  });

  it("finds the goalie figure in the middle", () => {
    expect(onGoalieFigure(0.5, 0.5)).toBe(true);
    expect(onGoalieFigure(0.05, 0.5)).toBe(false);
    expect(onGoalieFigure(0.2, 0.15)).toBe(true); // the stick head
    expect(onGoalieFigure(0.9, 0.5)).toBe(false);
    expect(onGoalieFigure(0.5, 0.02)).toBe(false);
  });

  it("only accepts points inside the picture", () => {
    expect(validShot(0.5, 0.5)).toBe(true);
    expect(validShot(-0.85, -0.65)).toBe(true);
    expect(validShot(5, 0.5)).toBe(false);
    expect(validShot(Number.NaN, 0.5)).toBe(false);
    expect(validShot("0.5", 0.5)).toBe(false);
  });

  it("rounds to three decimals", () => {
    expect(roundShot(0.123456)).toBe(0.123);
  });

  it("classifies outcomes", () => {
    expect(outcomeOf("goal", 0.2, 0.2, false)).toBe("goal");
    expect(outcomeOf("goal_allowed", 0.8, 0.8, false)).toBe("goal");
    expect(outcomeOf("shot", 0.5, 0.5, true)).toBe("on_goal");
    expect(outcomeOf("shot", 0.2, 0.3, false)).toBe("on_goal");
    expect(outcomeOf("shot", 1.3, 0.3, false)).toBe("off");
    expect(outcomeOf("goalie_save", 0.2, 0.3, false)).toBe("on_goal");
    expect(outcomeOf("opp_shot_wide", 0.5, 0.5, false)).toBe("off");
  });

  it("summarizes a set of shots", () => {
    const s = summarizeShots([
      { kind: "goal", x: 0.1, y: 0.1, onGoalie: false },
      { kind: "shot", x: 0.5, y: 0.5, onGoalie: true },
      { kind: "shot", x: 0.2, y: 0.8, onGoalie: false },
      { kind: "shot", x: 1.4, y: 0.4, onGoalie: false },
    ]);
    expect(s).toEqual({ shots: 4, goals: 1, onGoal: 2, off: 1, hitGoalie: 1 });
  });
});
