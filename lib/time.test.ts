import { describe, expect, it } from "vitest";
import { formatManila, manilaToUtc, utcToManila } from "./time";

describe("formatManila", () => {
  it("adds 8 hours to a UTC time", () => {
    expect(formatManila("2026-03-10T02:15:00Z")).toMatch(/Mar 10, 2026.*10:15\sAM/);
  });

  it("rolls over to the next day after midnight in Manila", () => {
    expect(formatManila(new Date("2026-01-01T23:30:00Z"))).toMatch(/Jan 2, 2026.*7:30\sAM/);
  });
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
