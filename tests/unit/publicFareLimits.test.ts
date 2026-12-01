import { describe, expect, it } from "vitest";
import { fitForSharing, fitLines, LINES_MAX, PublicFare } from "../../src/features/share/publicFare";

const charges = (count: number) => Array.from({ length: count }, (_, index) => ({ label: "Charge " + (index + 1), amount: 5 }));

describe("shared fare limits", () => {
  it("cuts a long charge name and adds up the lines past the limit as Other charges", () => {
    expect(fitLines([{ label: "x".repeat(140), amount: 7 }])).toEqual([{ label: "x".repeat(100), amount: 7 }]);
    const fitted = fitLines([{ label: "Base fare", amount: 90 }, ...charges(20)]);
    expect(fitted).toHaveLength(LINES_MAX);
    expect(fitted.at(-1)).toEqual({ label: "Other charges", amount: 30 });
    expect(fitted.reduce((sum, line) => sum + line.amount, 0)).toBe(190);
  });

  it("saves a fare the rider's page can read", () => {
    const fare = { from: "Borough Park", to: "y".repeat(300), amount: "$190", lines: [{ label: "Base fare", amount: 90 }, ...charges(20)] };
    const saved = fitForSharing(fare);
    expect(PublicFare.safeParse(saved).success).toBe(true);
    expect(saved.to).toHaveLength(250);
  });

  it("still opens a link saved past the limits", () => {
    const parsed = PublicFare.safeParse({ from: "Borough Park", to: "JFK", amount: "$190", lines: [{ label: "z".repeat(120), amount: 90 }, ...charges(20)] });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.lines).toHaveLength(LINES_MAX);
    expect(parsed.data?.lines?.[0]?.label).toHaveLength(100);
  });
});
