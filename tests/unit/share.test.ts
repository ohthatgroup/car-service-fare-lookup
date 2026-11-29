import { expect, test } from "vitest";
import { fareFromHash } from "../../src/features/share/query";
import { FARE_CODE, fareLinkFor, newFareCode, offlineFareLink, PublicFare } from "../../src/features/share/publicFare";
import { ownQuoteRoute } from "../../src/features/share/SharedFareScreen";

test("a new fare code is 32 hex characters, the format the database looks up", () => {
  const code = newFareCode();
  expect(code).toMatch(FARE_CODE);
  expect(fareLinkFor("https://farelookup.vercel.app", code)).toBe("https://farelookup.vercel.app/s/v" + code);
});

test("with no signal the link carries the route and price itself", () => {
  const link = offlineFareLink("https://farelookup.vercel.app", { from: "Borough Park", to: "JFK", round: true, amount: "$145" });
  expect(link).toBe("https://farelookup.vercel.app/q?f=Borough+Park&t=JFK&trip=round&a=%24145");
});

test("fares sent in the address before the rewrite still open", () => {
  const fare = { from: "Borough Park", to: "JFK", amount: "$85", round: false };
  expect(fareFromHash("#fare=" + encodeURIComponent(JSON.stringify(fare)))).toEqual(fare);
  expect(fareFromHash("#fare=not-json")).toBeNull();
  expect(fareFromHash("#fare=" + encodeURIComponent(JSON.stringify({ from: "A" })))).toBeNull();
});

test("a shared fare with a bad photo still shows, without the photo", () => {
  const fare = PublicFare.parse({ amount: "$85", vehicle: { name: "Sienna", photo: "javascript:alert(1)" } });
  expect(fare.vehicle).toEqual({ name: "Sienna", photo: null });
});

test("own quote from a zone fare starts at the base", () => {
  expect(ownQuoteRoute({ from: "Borough Park", to: "Flatbush zone fare · 34, 35 × S/T", amount: "$35", round: true }))
    .toEqual({ from: "Borough Park", to: undefined, round: false });
  expect(ownQuoteRoute({ from: "Borough Park", to: "JFK", amount: "$130", round: true }))
    .toEqual({ from: "Borough Park", to: "JFK", round: true });
});
