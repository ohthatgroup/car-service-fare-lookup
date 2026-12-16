import { describe, expect, it } from "vitest";
import { calculatedFare } from "./directions";

describe("calculatedFare", () => {
  it("prices a route the sheet doesn't list by the formula, round trip at 1.5 times", () => {
    const { fare } = calculatedFare("1300 50th St, Brooklyn, NY", "27 Main St, Monsey, NY", { miles: 42.5, minutes: 66, tolls: 26.17 });
    expect(fare.price).toBe("$185.00");
    expect(fare.round_trip).toBe("$280.00");
    expect(fare.origin).toBe("calculated");
    expect([fare.miles, fare.minutes, fare.tolls]).toEqual([42.5, 66, 26.17]);
  });

  it("prices a city trip by the mile and the minute", () => {
    // 10 mi × $4.63 + 30 min × $0.42 = $58.90, to the nearest $5.
    expect(calculatedFare("A", "B", { miles: 10, minutes: 30, tolls: 0 }).fare.price).toBe("$60.00");
  });
});

describe("decodePolyline", () => {
  it("reads Google's encoded line as longitude, latitude points", async () => {
    const { decodePolyline } = await import("./directions");
    // Google's own example: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453).
    expect(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
  });
});
