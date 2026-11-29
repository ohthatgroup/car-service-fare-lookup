import { expect, test } from "vitest";
import { parseSearch, stringifySearch } from "../../src/app/searchParams";
import { QuoteSearch } from "../../src/features/quote/route";

test("old links keep every option as plain text", () => {
  const search = QuoteSearch.parse(parseSearch("?f=Boro+Park&t=JFK%20Airport&trip=round&mv=1&ap=1"));
  expect(search).toEqual({ f: "Boro Park", t: "JFK Airport", trip: "round", mv: "1", ap: "1" });
});

test("a place that looks like a number stays a name", () => {
  expect(QuoteSearch.parse(parseSearch("?f=1&t=40%208th%20Ave.")).f).toBe("1");
});

test("links are written the way the old app wrote them", () => {
  expect(stringifySearch({ f: "Borough Park", t: "JFK", trip: "round", mv: "1", ap: undefined })).toBe("?f=Borough+Park&t=JFK&trip=round&mv=1");
  expect(stringifySearch({})).toBe("");
});
