import { describe, expect, it } from "vitest";
import { ALERT_KINDS, dayBefore, FLIGHT_KINDS, newYork, notPaidNotice, picked, rideLead, wants } from "../../supabase/functions/ride-alerts/kinds";
import { ARRIVE_CHOICES, arriveLabel, LEAD_CHOICES, leadLabel, minuteOptions } from "../../src/features/rides/alertTimes";

describe("which device gets an alert", () => {
  it("one signed up before there were kinds gets all it got before, and not the new Not paid", () => {
    const old = { alerts_on: true, alerts: {} };
    expect(Object.keys(ALERT_KINDS).filter(kind => wants(old, kind as keyof typeof ALERT_KINDS))).toEqual(["headOut", "noLeave", "flightLate", "flightAir", "flightTime", "flightLanded"]);
  });
  it("goes by its own picks, and gets none while it's off", () => {
    expect(wants({ alerts_on: true, alerts: { headOut: false, notPaid: true } }, "headOut")).toBe(false);
    expect(wants({ alerts_on: true, alerts: { headOut: false, notPaid: true } }, "notPaid")).toBe(true);
    expect(wants({ alerts_on: false, alerts: { notPaid: true } }, "notPaid")).toBe(false);
  });
  it("keeps the default when a pick can't be read", () => {
    for (const alerts of [null, "on", { headOut: "no" }]) expect(picked(alerts, "headOut")).toBe(true);
  });
  it("every flight notice has its kind", () => {
    for (const key of ["late", "air", "leave", "landed"]) expect(FLIGHT_KINDS[key]).toBeDefined();
  });
});

describe("a ride's own alert", () => {
  it("follows Settings until it's set, and can be none", () => {
    expect(rideLead(null, 10)).toBe(10);
    expect(rideLead(undefined, 0)).toBe(0);
    expect(rideLead(0, 10)).toBe(0);
    expect(rideLead(30, 10)).toBe(30);
    expect(rideLead(-1, 10)).toBeNull();
  });
  it("offers the minutes in use even when they aren't a usual choice", () => {
    expect(minuteOptions(LEAD_CHOICES, [7], leadLabel).map(option => option.value)).toEqual(["0", "5", "7", "10", "15", "30", "60"]);
    expect(minuteOptions([-1, 0, 5], [5, 0], leadLabel).map(option => option.label)).toEqual(["Off", "When it’s time to leave", "5 min before leaving"]);
    expect(minuteOptions(ARRIVE_CHOICES, [0], arriveLabel)[0]?.label).toBe("On time");
  });
});

describe("the Not paid alert", () => {
  const job = (id: string, fare: number | null, customer: string | null = null) => ({ id, fare, customer, pickup: "Monsey", destination: "JFK" });
  it("adds up what the day's rides still owe", () => {
    expect(notPaidNotice([job("a", 100, "Weiss"), job("b", 85.5), job("c", 60, "Katz")], [{ job_id: "a", amount: 40 }, { job_id: "c", amount: "60" }]))
      .toEqual({ title: "2 rides not paid", body: "$145.50 · Weiss, JFK" });
    expect(notPaidNotice([job("a", 100)], [])).toEqual({ title: "1 ride not paid", body: "$100 · JFK" });
  });
  it("says nothing when all is paid, or a ride has no fare", () => {
    expect(notPaidNotice([job("a", 100), job("b", null)], [{ job_id: "a", amount: 60 }, { job_id: "a", amount: 40 }])).toBeNull();
  });
  it("goes by New York's day and hour", () => {
    expect(newYork(Date.parse("2026-12-29T03:30:00Z"))).toEqual({ date: "2026-12-28", hour: 22 });
    expect(newYork(Date.parse("2026-12-28T14:05:00Z"))).toEqual({ date: "2026-12-28", hour: 9 });
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
  });
});
