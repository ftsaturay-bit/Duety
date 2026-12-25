import { describe, expect, it } from "vitest";
import { buildDashboard } from "./dashboard";

const project = (id: string, plan_confirmed_at: string | null = null) => ({
  id,
  name: `Project ${id}`,
  plan_confirmed_at,
});
const task = (id: string, project_id: string, changes = {}) => ({
  id,
  project_id,
  title: id,
  current_owner: "me",
  agreed_hours: 1,
  created_at: "2026-04-01T00:00:00Z",
  deadline: "2026-05-01T12:00:00Z",
  status: "assigned",
  ...changes,
});

describe("buildDashboard", () => {
  it("counts down to the next deadline and lists my other unfinished tasks by deadline", () => {
    const { next, upNext } = buildDashboard(
      "me",
      [project("a"), project("b")],
      [
        task("last", "b", { agreed_hours: 8, deadline: "2026-05-03T12:00:00Z" }),
        task("next", "b", { deadline: "2026-05-01T14:00:00Z" }),
        task("sent back", "a", { status: "changes_requested", deadline: "2026-05-02T12:00:00Z" }),
        task("overdue", "a", { deadline: "2026-04-30T12:00:00Z" }),
        task("submitted", "a", { status: "submitted" }),
        task("approved", "a", { status: "approved" }),
        task("someone else's", "a", { current_owner: "you" }),
        task("open", "a", { current_owner: null, status: "open" }),
      ],
      [],
      Date.parse("2026-05-01T12:00:00Z"),
    );
    expect(next).toMatchObject({
      title: "next",
      project: "Project b",
      startBy: "2026-05-01T12:45:00.000Z",
    });
    expect(upNext.map((t) => [t.title, t.overdue])).toEqual([
      ["overdue", true],
      ["sent back", false],
      ["last", false],
    ]);
  });

  it("counts open tasks and says which plans wait for me", () => {
    const { projects } = buildDashboard(
      "me",
      [project("waiting"), project("mine done"), project("confirmed", "2026-04-01"), project("empty")],
      [
        task("1", "waiting", { current_owner: null, status: "open" }),
        task("2", "waiting"),
        task("3", "mine done"),
        task("4", "confirmed"),
      ],
      [
        { project_id: "waiting", user_id: "you" },
        { project_id: "mine done", user_id: "me" },
      ],
    );
    expect(projects.map((p) => [p.id, p.openCount, p.needsMyConfirmation])).toEqual([
      ["waiting", 1, true],
      ["mine done", 0, false],
      ["confirmed", 0, false],
      ["empty", 0, false],
    ]);
  });

  it("puts my tasks on their Philippine day for the next seven days", () => {
    const { week, taskCount, dueThisWeek } = buildDashboard(
      "me",
      [project("a")],
      [
        task("yesterday", "a", { deadline: "2026-04-30T15:59:00Z" }),
        task("tonight", "a", { deadline: "2026-05-01T15:59:00Z" }),
        task("after midnight", "a", { deadline: "2026-05-01T16:00:00Z" }),
        task("last day", "a", { deadline: "2026-05-07T15:59:00Z" }),
        task("next week", "a", { deadline: "2026-05-07T16:00:00Z" }),
        task("not mine", "a", { current_owner: "you" }),
      ],
      [],
      Date.parse("2026-05-01T12:00:00Z"),
    );
    expect(week.map((day) => [day.date, ...day.tasks.map((t) => t.title)])).toEqual([
      ["2026-05-01", "tonight"],
      ["2026-05-02", "after midnight"],
      ["2026-05-03"],
      ["2026-05-04"],
      ["2026-05-05"],
      ["2026-05-06"],
      ["2026-05-07", "last day"],
    ]);
    expect([taskCount, dueThisWeek]).toEqual([5, 3]);
  });
});
