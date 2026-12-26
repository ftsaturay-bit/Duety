import { describe, expect, it } from "vitest";
import { projectTints } from "./colors";

describe("projectTints", () => {
  const old = { id: "old", created_at: "2026-01-01T00:00:00Z" };
  const middle = { id: "middle", created_at: "2026-02-01T00:00:00Z" };
  const added = { id: "added", created_at: "2026-03-01T00:00:00Z" };

  it("gives projects different colors, whatever order they come in", () => {
    const tints = projectTints([middle, old]);
    expect(tints.get("old")).not.toEqual(tints.get("middle"));
    expect(projectTints([old, middle])).toEqual(new Map([...tints].reverse()));
  });

  it("keeps the old colors when a project is added", () => {
    const before = projectTints([old, middle]);
    const after = projectTints([added, middle, old]);
    expect(after.get("old")).toEqual(before.get("old"));
    expect(after.get("middle")).toEqual(before.get("middle"));
  });
});
