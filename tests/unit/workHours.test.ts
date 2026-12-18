import { afterEach, describe, expect, it } from "vitest";
import { dayStartsAt, nightStartsAt, setWorkHours, workDay } from "../../src/features/ledger";

afterEach(() => setWorkHours(undefined));

describe("the driver's day hours", () => {
  it("are 4 AM and 8 PM unless set, and a value out of range keeps them", () => {
    setWorkHours({});
    expect([dayStartsAt(), nightStartsAt()]).toEqual([4, 20]);
    setWorkHours({ dayStartsAt: 12, nightStartsAt: 3 });
    expect([dayStartsAt(), nightStartsAt()]).toEqual([4, 20]);
  });

  it("move where a work day starts", () => {
    // 5:30 AM in New York on Dec 18.
    const at = new Date("2026-12-18T10:30:00Z");
    expect(workDay(at)).toBe("2026-12-18");
    setWorkHours({ dayStartsAt: 6 });
    expect(workDay(at)).toBe("2026-12-17");
  });
});
