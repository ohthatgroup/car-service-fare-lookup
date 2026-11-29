import { describe, expect, test } from "vitest";
import { NO_EXTRAS, rateQuote, waitHoursOf, type Extras } from "../../src/features/pricing";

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

describe("waiting counted as time", () => {
  test("waiting charged by the hour adds its hours", () => {
    expect(waitHoursOf({ ...NO_EXTRAS, wait: { amount: "40", unit: "hour", hours: 1.5 } })).toBe(1.5);
  });

  test("a flat waiting charge, or none, adds no time", () => {
    expect(waitHoursOf({ ...NO_EXTRAS, wait: { amount: "40", unit: "once", hours: 2 } })).toBe(0);
    expect(waitHoursOf(NO_EXTRAS)).toBe(0);
  });
});
