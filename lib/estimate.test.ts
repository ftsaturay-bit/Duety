import { afterEach, describe, expect, it, vi } from "vitest";
import {
  estimateHours,
  hoursRange,
  lastSafeStart,
  lastSafeStartPassed,
  maxAgreedHours,
  type Difficulty,
  type Size,
} from "./estimate";

describe("estimate", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

  it("counts back the high end of the agreed hours", () => {
    expect(lastSafeStart("2026-03-10T12:00:00Z", 4).toISOString()).toBe("2026-03-10T07:00:00.000Z");
  });

  it("has passed only after the last safe start", () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-03-10T07:00:00Z");
    expect(lastSafeStartPassed("2026-03-10T12:00:00Z", 4)).toBe(false);
    vi.setSystemTime("2026-03-10T07:00:01Z");
    expect(lastSafeStartPassed("2026-03-10T12:00:00Z", 4)).toBe(true);
  });
});
