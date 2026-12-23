import { describe, expect, it } from "vitest";
import { buildDashboard } from "./dashboard";

const project = (id: string, plan_confirmed_at: string | null = null) => ({
  id,
  name: `Project ${id}`,
  final_deadline: "2026-06-01T00:00:00Z",
  plan_confirmed_at,
});
const task = (id: string, project_id: string, changes = {}) => ({
  id,
  project_id,
  title: id,
  current_owner: "me",
  agreed_hours: 1,
  deadline: "2026-05-01T12:00:00Z",
  status: "assigned",
  ...changes,
});

describe("buildDashboard", () => {
  it("lists my unfinished tasks from every project, earliest start first", () => {
    const { myTasks } = buildDashboard(
      "me",
      [project("a"), project("b")],
      [
        task("short", "a"),
        task("long, due later", "b", { agreed_hours: 8, deadline: "2026-05-01T14:00:00Z" }),
        task("sent back", "a", { status: "changes_requested", deadline: "2026-05-02T12:00:00Z" }),
        task("submitted", "a", { status: "submitted" }),
        task("approved", "a", { status: "approved" }),
        task("someone else's", "a", { current_owner: "you" }),
        task("open", "a", { current_owner: null, status: "open" }),
      ],
      [],
    );
    expect(myTasks.map((t) => [t.title, t.project])).toEqual([
      ["long, due later", "Project b"],
      ["short", "Project a"],
      ["sent back", "Project a"],
    ]);
  });

  it("counts tasks and says which plans wait for me", () => {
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
    expect(projects.map((p) => [p.id, p.taskCount, p.openCount, p.needsMyConfirmation])).toEqual([
      ["waiting", 2, 1, true],
      ["mine done", 1, 0, false],
      ["confirmed", 1, 0, false],
      ["empty", 0, 0, false],
    ]);
  });
});
