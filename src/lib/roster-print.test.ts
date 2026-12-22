import { describe, expect, it } from "vitest";
import { printLayout, sortForPrint } from "./roster-print";

describe("sortForPrint", () => {
  it("orders by jersey number, numerically, with unnumbered players last", () => {
    const sorted = sortForPrint([
      { name: "Zed", number: "10" },
      { name: "Amy", number: null },
      { name: "Bea", number: "2" },
      { name: "Cat", number: "1" },
      { name: "Dee", number: "" },
    ]);
    expect(sorted.map((p) => p.name)).toEqual(["Cat", "Bea", "Zed", "Amy", "Dee"]);
  });

  it("breaks ties by name", () => {
    const sorted = sortForPrint([
      { name: "Bea", number: "5" },
      { name: "Amy", number: "5" },
    ]);
    expect(sorted.map((p) => p.name)).toEqual(["Amy", "Bea"]);
  });
});

describe("printLayout", () => {
  it("uses one big column for a small team", () => {
    expect(printLayout(10)).toEqual({ columns: 1, rows: 10 });
    expect(printLayout(12)).toEqual({ columns: 1, rows: 12 });
  });
  it("uses two columns for a mid-size team", () => {
    expect(printLayout(13)).toEqual({ columns: 2, rows: 7 });
    expect(printLayout(20)).toEqual({ columns: 2, rows: 10 });
  });
  it("uses three columns beyond that", () => {
    expect(printLayout(30)).toEqual({ columns: 3, rows: 10 });
  });
  it("handles an empty roster", () => {
    expect(printLayout(0)).toEqual({ columns: 1, rows: 1 });
  });
});
