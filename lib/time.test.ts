import { describe, expect, it } from "vitest";
import { formatManila, formatManilaShort, formatManilaTime, greeting, hoursLeft, manilaToUtc, timeAgo, timeLeft, utcToManila } from "./time";

describe("formatManila", () => {
  it("adds 8 hours to a UTC time", () => {
    expect(formatManila("2026-03-10T02:15:00Z")).toMatch(/Mar 10, 2026.*10:15\sAM/);
  });

  it("rolls over to the next day after midnight in Manila", () => {
    expect(formatManila(new Date("2026-01-01T23:30:00Z"))).toMatch(/Jan 2, 2026.*7:30\sAM/);
  });
});

it("formatManilaTime shows only the time in Manila", () => {
  expect(formatManilaTime("2026-03-10T12:00:00Z")).toMatch(/^8:00\sPM$/i);
});

describe("manilaToUtc", () => {
  it("reads the value as Philippine time", () => {
    expect(manilaToUtc("2026-03-10T10:15")).toBe("2026-03-10T02:15:00.000Z");
    expect(manilaToUtc("2026-01-01T07:30")).toBe("2025-12-31T23:30:00.000Z");
  });

  it("rejects values that aren't a real date and time", () => {
    for (const bad of ["", "2026-03-10", "2026-02-30T10:00", "2026-13-01T10:00", "soon"]) {
      expect(manilaToUtc(bad)).toBeNull();
    }
  });
});

describe("utcToManila", () => {
  it("turns a stored time back into what was typed", () => {
    expect(utcToManila("2025-12-31T23:30:00+00:00")).toBe("2026-01-01T07:30");
    expect(utcToManila(manilaToUtc("2026-03-10T10:15")!)).toBe("2026-03-10T10:15");
  });
});

describe("timeLeft", () => {
  const now = Date.parse("2026-03-10T12:00:00Z");

  it.each([
    ["2026-03-10T14:15:30Z", [0, 2, 15, 30]],
    ["2026-03-12T11:59:59Z", [1, 23, 59, 59]],
    ["2026-03-13T12:00:00Z", [3, 0, 0, 0]],
    ["2026-03-10T11:00:00Z", [0, 0, 0, 0]],
  ])("splits the time until %s", (deadline, [days, hours, minutes, seconds]) => {
    expect(timeLeft(deadline, now)).toEqual({ days, hours, minutes, seconds });
  });
});

describe("short dates", () => {
  const now = Date.parse("2026-03-10T12:00:00Z"); // Tuesday, 8 PM in Manila

  it.each([
    ["2026-03-10T14:00:00Z", "today, 10:00 PM"],
    ["2026-03-10T16:00:00Z", "tomorrow, 12:00 AM"],
    ["2026-03-13T10:00:00Z", "Fri, 6:00 PM"],
    ["2026-03-17T10:00:00Z", "Mar 17, 6:00 PM"],
    ["2026-03-09T15:00:00Z", "yesterday, 11:00 PM"],
    ["2026-03-06T10:00:00Z", "Mar 6, 6:00 PM"],
  ])("writes %s", (value, text) => {
    expect(formatManilaShort(value, now).replace(/\s/g, " ")).toBe(text);
  });

  it("says how long ago something happened", () => {
    expect(timeAgo("2026-03-10T11:59:30Z", now)).toBe("Just now");
    expect(timeAgo("2026-03-10T11:40:00Z", now)).toBe("20 min ago");
    expect(timeAgo("2026-03-10T09:00:00Z", now)).toBe("3 hr ago");
    expect(timeAgo("2026-03-08T09:00:00Z", now)).toBe("Mar 8");
  });

  it("greets by Philippine time", () => {
    expect(greeting(Date.parse("2026-03-10T03:59:00Z"))).toBe("Good morning");
    expect(greeting(Date.parse("2026-03-10T04:00:00Z"))).toBe("Good afternoon");
    expect(greeting(Date.parse("2026-03-10T10:00:00Z"))).toBe("Good evening");
  });
});

it("hoursLeft counts down the 24 hours after submitting", () => {
  const at = "2026-03-10T00:00:00.123456+00:00";
  expect(hoursLeft(at, Date.parse("2026-03-10T15:30:00Z"))).toBe("in 8 hours");
  expect(hoursLeft(at, Date.parse("2026-03-10T22:30:00Z"))).toBe("in 1 hour");
  expect(hoursLeft(at, Date.parse("2026-03-10T23:30:00Z"))).toBe("in less than an hour");
});
