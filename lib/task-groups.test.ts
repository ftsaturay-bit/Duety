import { expect, it } from "vitest";
import { groupTasks } from "./task-groups";

const now = Date.parse("2026-03-10T12:00:00Z");
const task = (id: string, current_owner: string | null, deadline: string, status = "assigned") => ({
  id,
  current_owner,
  deadline,
  status,
  agreed_hours: 4, // so the last safe start is 5 hours before the deadline
});

it("groups tasks by owner and marks the ones short on time", () => {
  const groups = groupTasks(
    "me",
    [
      task("overdue", "me", "2026-03-10T11:00:00Z"),
      task("late", "me", "2026-03-10T16:00:00Z"),
      task("soon", "ben", "2026-03-11T16:59:00Z"),
      task("calm", null, "2026-03-11T17:00:00Z", "open"),
      task("done", "me", "2026-03-10T11:00:00Z", "approved"),
    ],
    now,
  );
  const show = (list: typeof groups.mine) => list.map((t) => [t.id, t.urgency, t.overdue]);

  expect(show(groups.mine)).toEqual([
    ["overdue", "late", true],
    ["late", "late", false],
    ["done", "calm", false],
  ]);
  expect(show(groups.others)).toEqual([["soon", "soon", false]]);
  expect(show(groups.open)).toEqual([["calm", "calm", false]]);
});
