import { describe, expect, test } from "vitest";
import { driverLines, NO_EXTRAS, rateQuote, type Extras } from "../../src/features/pricing";

const toll: Extras = { ...NO_EXTRAS, addons: [{ name: "Toll", amount: "7" }] };

describe("your rate as a quote", () => {
  test("is your rate alone until you change it", () => {
    expect(rateQuote(90, null, "rate-oneway", NO_EXTRAS)).toEqual({ complex: false, total: 90, lines: [{ label: "Base fare", amount: 90 }] });
  });

  test("a price you set replaces your rate, and charges add to it", () => {
    const quote = rateQuote(90, { trip: "rate-oneway", price: 120 }, "rate-oneway", toll);
    expect(quote.total).toBe(127);
    expect(quote.lines).toEqual([{ label: "List price", amount: 90 }, { label: "Base fare", amount: 120 }, { label: "Toll", amount: 7 }]);
  });

  test("a price set for the fare sheet or the other trip leaves your rate alone", () => {
    expect(rateQuote(90, { trip: "oneway", price: 120 }, "rate-oneway", NO_EXTRAS).total).toBe(90);
    expect(rateQuote(90, { trip: "rate-round", price: 200 }, "rate-oneway", NO_EXTRAS).total).toBe(90);
  });
});

describe("the driver's breakdown", () => {
  test("a changed price reads as the price it replaced and the change, adding up to the total", () => {
    const quote = rateQuote(90, { trip: "rate-oneway", price: 120 }, "rate-oneway", toll);
    const lines = driverLines(quote.lines, "Your rate");
    expect(lines).toEqual([
      { label: "Your rate", amount: 90 },
      { label: "Adjusted", amount: 30, change: true },
      { label: "Toll", amount: 7 },
    ]);
    expect(lines.reduce((total, line) => total + line.amount, 0)).toBe(quote.total);
  });

  test("a lower price is a negative change", () => {
    expect(driverLines([{ label: "List price", amount: 85 }, { label: "Base fare", amount: 79.5 }], "Fare sheet"))
      .toEqual([{ label: "Fare sheet", amount: 85 }, { label: "Adjusted", amount: -5.5, change: true }]);
  });

  test("an unchanged price is the quote's own lines", () => {
    const lines = [{ label: "Base fare", amount: 85 }, { label: "Mini van", amount: 10 }];
    expect(driverLines(lines, "Fare sheet")).toEqual(lines);
  });
});
