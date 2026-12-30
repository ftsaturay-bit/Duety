import { describe, expect, it } from "vitest";
import { addDays, monthDays, openingDay, shiftMonth } from "./calendar";

it("addDays and shiftMonth cross the new year", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  expect(shiftMonth("2027-01", -1)).toBe("2026-12");
});

describe("monthDays", () => {
  it("fills whole weeks, Sunday to Saturday", () => {
    const days = monthDays("2027-01"); // starts on a Friday, ends on a Sunday
    expect(days).toHaveLength(42);
    expect([days[0], days[5], days[41]]).toEqual(["2026-12-27", "2027-01-01", "2027-02-06"]);
  });

  it("adds no extra week when the month already fits", () => {
    const days = monthDays("2026-02"); // 28 days from a Sunday
    expect([days.length, days[0], days[27]]).toEqual([28, "2026-02-01", "2026-02-28"]);
    expect(monthDays("2028-02")).toContain("2028-02-29");
  });
});

it("openingDay picks today, then the first day with something due, then the 1st", () => {
  const due = ["2027-01-06", "2027-01-04", "2026-12-30"];
  expect(openingDay("2026-12", "2026-12-27", due)).toBe("2026-12-27");
  expect(openingDay("2027-01", "2026-12-27", due)).toBe("2027-01-04");
  expect(openingDay("2027-02", "2026-12-27", due)).toBe("2027-02-01");
});
