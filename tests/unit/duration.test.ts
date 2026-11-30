import { describe, expect, it } from "vitest";
import { joinMinutes, splitMinutes } from "../../src/ui/Fields";

describe("hours and minutes", () => {
  it("shows a total in minutes as hours and minutes", () => {
    expect(splitMinutes("100")).toEqual({ hours: "1", minutes: "40" });
    expect(splitMinutes("60")).toEqual({ hours: "1", minutes: "0" });
    expect(splitMinutes("45")).toEqual({ hours: "", minutes: "45" });
    expect(splitMinutes("")).toEqual({ hours: "", minutes: "" });
  });

  it("adds what was typed back up to minutes, minutes over 60 included", () => {
    expect(joinMinutes({ hours: "2", minutes: "" })).toBe("120");
    expect(joinMinutes({ hours: "1", minutes: "90" })).toBe("150");
    expect(joinMinutes({ hours: "", minutes: "12" })).toBe("12");
    expect(joinMinutes({ hours: "", minutes: "" })).toBe("");
  });
});
