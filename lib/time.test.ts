import { describe, expect, it } from "vitest";
import { formatManila } from "./time";

describe("formatManila", () => {
  it("adds 8 hours to a UTC time", () => {
    expect(formatManila("2026-03-10T02:15:00Z")).toMatch(/Mar 10, 2026.*10:15\sAM/);
  });

  it("rolls over to the next day after midnight in Manila", () => {
    expect(formatManila(new Date("2026-01-01T23:30:00Z"))).toMatch(/Jan 2, 2026.*7:30\sAM/);
  });
});
