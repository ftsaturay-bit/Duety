import { describe, expect, it } from "vitest";
import {
  describeHours,
  estimateHours,
  hoursRange,
  lastSafeStart,
  maxAgreedHours,
  urgency,
  type Difficulty,
  type Size,
} from "./estimate";

describe("estimate", () => {
  it.each<[Size, Difficulty, number]>([
    ["S", "easy", 0.75],
    ["S", "medium", 1],
    ["S", "hard", 1.25],
    ["M", "easy", 2.25],
    ["M", "medium", 3],
    ["M", "hard", 3.75],
    ["L", "easy", 3.75],
    ["L", "medium", 5],
    ["L", "hard", 6.25],
  ])("%s %s is %d hours", (size, difficulty, hours) => {
    expect(estimateHours(size, difficulty)).toBe(hours);
    expect(hours).toBeLessThanOrEqual(maxAgreedHours);
  });

  it("gives a range of 25% either way", () => {
    expect(hoursRange(4)).toEqual({ low: 3, high: 5 });
  });

  it.each([
    [0.75, "45 minutes"],
    [1, "1 hour"],
    [2.25, "2.5 hours"],
    [3, "3 hours"],
    [6.25, "6.5 hours"],
  ])("describes %d as %s", (hours, text) => {
    expect(describeHours(hours)).toBe(text);
  });

  it("counts back the high end of the agreed hours", () => {
    expect(lastSafeStart("2026-03-10T12:00:00Z", 4).toISOString()).toBe("2026-03-10T07:00:00.000Z");
  });

  it.each([
    ["2026-03-09T06:59:00Z", "calm"],
    ["2026-03-09T07:00:01Z", "soon"],
    ["2026-03-10T07:00:00Z", "soon"],
    ["2026-03-10T07:00:01Z", "late"],
  ])("at %s a task due at noon on Mar 10 is %s", (now, expected) => {
    expect(urgency("2026-03-10T12:00:00Z", 4, Date.parse(now))).toBe(expected);
  });
});
