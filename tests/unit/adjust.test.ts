import { describe, expect, test } from "vitest";
import { MINIVAN, NO_EXTRAS, rateQuote, waitHoursOf, type Extras } from "../../src/features/pricing";
import type { BaseRule } from "../../src/features/fares";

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

describe("your rate with the mini van", () => {
  // Up to $100 one way adds $10 ($20 round trip); up to $200 adds $20 ($40).
  const rule = { base: "Borough Park", airport_pickup_fee: null, minivan_brackets: [[100, 10, 20], [200, 20, 40]], grid_label: null } as unknown as BaseRule;

  test("one way adds the mini van amount sized from your rate", () => {
    const quote = rateQuote(90, null, "rate-oneway", NO_EXTRAS, { rule, oneWay: 150 });
    expect(quote.total).toBe(100);
    expect(quote.lines).toEqual([{ label: "Base fare", amount: 90 }, { label: MINIVAN, amount: 10 }]);
  });

  test("a price you set sizes it, and your own line name shows", () => {
    const quote = rateQuote(90, { trip: "rate-oneway", price: 150 }, "rate-oneway", NO_EXTRAS, { rule, oneWay: 80, label: "Van" });
    expect(quote.total).toBe(170);
    expect(quote.lines.at(-1)).toEqual({ label: "Van", amount: 20 });
  });

  test("a round trip sizes it from the route's one-way price", () => {
    expect(rateQuote(180, null, "rate-round", NO_EXTRAS, { rule, oneWay: 90 }).total).toBe(200);
  });

  test("switched off, or with no bands, it adds nothing", () => {
    expect(rateQuote(90, null, "rate-oneway", NO_EXTRAS, null).total).toBe(90);
    expect(rateQuote(90, null, "rate-oneway", NO_EXTRAS, { rule: undefined, oneWay: 90 }).total).toBe(90);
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

describe("stops as an add-on", () => {
  test("$20 a stop times 2 adds $40", () => {
    const quote = rateQuote(90, null, "rate-oneway", { ...NO_EXTRAS, stops: { amount: "20", count: 2 } });
    expect(quote.total).toBe(130);
    expect(quote.lines).toEqual([{ label: "Base fare", amount: 90 }, { label: "Stops (2 × $20)", amount: 40 }]);
  });

  test("a blank price per stop adds nothing", () => {
    expect(rateQuote(90, null, "rate-oneway", { ...NO_EXTRAS, stops: { amount: "", count: 2 } }).total).toBe(90);
  });

  test("one stop is a single charge", () => {
    const quote = rateQuote(90, null, "rate-oneway", { ...NO_EXTRAS, stops: { amount: "20", count: 1 } });
    expect(quote.total).toBe(110);
    expect(quote.lines[1]).toEqual({ label: "Stops (1 × $20)", amount: 20 });
  });
});

describe("tolls as an add-on", () => {
  test("a $12 toll adds a Tolls line", () => {
    const quote = rateQuote(90, null, "rate-oneway", { ...NO_EXTRAS, tolls: "12" });
    expect(quote.total).toBe(102);
    expect(quote.lines).toEqual([{ label: "Base fare", amount: 90 }, { label: "Tolls", amount: 12 }]);
  });

  test("a blank toll adds nothing", () => {
    expect(rateQuote(90, null, "rate-oneway", { ...NO_EXTRAS, tolls: "" }).total).toBe(90);
  });

  test("tolls sit with the other add-ons: wait, tolls, stops, then custom charges", () => {
    const quote = rateQuote(90, null, "rate-oneway", {
      ...NO_EXTRAS,
      wait: { amount: "45", unit: "hour", hours: 1 },
      tolls: "12",
      stops: { amount: "20", count: 2 },
      addons: [{ name: "Car seat", amount: "10" }],
    });
    expect(quote.total).toBe(90 + 45 + 12 + 40 + 10);
    expect(quote.lines.map(line => line.label)).toEqual([
      "Base fare",
      "Wait (1 hr × $45/hr)",
      "Tolls",
      "Stops (2 × $20)",
      "Car seat",
    ]);
  });
});
