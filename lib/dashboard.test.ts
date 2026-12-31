import { describe, expect, it } from "vitest";
import { accomplished, buildDashboard, groupMyTasks, tasksToApprove, type Review } from "./dashboard";
import type { PlanChange } from "./plan-changes";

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
  deadline: "2026-05-01T12:00:00Z",
  status: "assigned",
  ...changes,
});
const change = (project_id: string, user_id: string, changes: Partial<PlanChange> = {}): PlanChange => ({
  project_id,
  user_id,
  task_id: "1",
  title: "Poster",
  field: "owner",
  old_value: "ben",
  new_value: "me",
  refused: false,
  first_time: false,
  ...changes,
});

it("groupMyTasks splits my tasks into late, the next 7 days and later", () => {
  const now = Date.parse("2026-05-01T12:00:00Z");
  const tasks = [
    task("midnight after", "a", { deadline: "2026-05-07T16:00:00Z" }),
    task("end of day seven", "b", { deadline: "2026-05-07T15:59:00Z" }), // 11:59 PM in Manila
    task("tonight", "a", { deadline: "2026-05-01T13:00:00Z" }),
    task("missed", "b", { deadline: "2026-05-01T11:00:00Z" }),
    task("someone else's", "a", { current_owner: "you" }),
  ];
  const { late, soon, later } = groupMyTasks("me", [project("a"), project("b")], tasks, now);
  expect([late, soon, later].map((group) => group.map((t) => t.title))).toEqual([
    ["missed"],
    ["tonight", "end of day seven"],
    ["midnight after"],
  ]);
});

it("tasksToApprove lists what I can vote on and haven't, oldest first", () => {
  const review = (task_id: string, submitted_at: string, changes: Partial<Review> = {}): Review => ({
    task_id,
    submitted_at,
    can_vote: true,
    my_choice: null,
    changes_reason: null,
    ...changes,
  });
  const tasks = ["newer", "older", "voted", "my own"].map((id) => task(id, "a", { status: "submitted" }));
  const waiting = tasksToApprove([project("a")], tasks, [
    review("newer", "2026-05-01T12:00:00.5+00:00"),
    review("older", "2026-05-01T11:00:00.123456+00:00"),
    review("voted", "2026-05-01T10:00:00+00:00", { my_choice: "approve" }),
    review("my own", "2026-05-01T10:00:00+00:00", { can_vote: false }),
    review("not loaded", "2026-05-01T10:00:00+00:00"),
  ]);
  expect(waiting.map((t) => [t.title, t.project, t.submitted_at])).toEqual([
    ["older", "Project a", "2026-05-01T11:00:00.123456+00:00"],
    ["newer", "Project a", "2026-05-01T12:00:00.5+00:00"],
  ]);
});

it("accomplished counts my approved tasks out of all I own", () => {
  const tasks = [
    task("1", "a", { status: "approved" }),
    task("2", "b", { status: "submitted" }),
    task("3", "a", { status: "removed" }),
    task("4", "a", { status: "approved", current_owner: "you" }),
  ];
  expect(accomplished("me", tasks)).toEqual({ done: 1, total: 2 });
  expect(accomplished("ben", tasks)).toBeNull();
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
      [],
      Date.parse("2026-05-01T12:00:00Z"),
    );
    expect(next).toMatchObject({
      title: "next",
      project: "Project b",
    });
    expect(upNext.map((t) => [t.title, t.overdue, t.urgency])).toEqual([
      ["overdue", true, "late"],
      ["sent back", false, "soon"],
      ["last", false, "calm"],
    ]);
  });

  it("counts open tasks and says which projects have changes I haven't answered", () => {
    const { projects } = buildDashboard(
      "me",
      [project("waiting"), project("said no"), project("confirmed", "2026-04-01"), project("empty")],
      [
        task("1", "waiting", { current_owner: null, status: "open" }),
        task("2", "waiting"),
        task("3", "said no"),
        task("4", "confirmed"),
      ],
      [],
      [
        change("waiting", "me"),
        change("waiting", "me", { field: "hours", refused: true }),
        change("said no", "me", { refused: true }),
        change("said no", "ben"),
        change("confirmed", "me"),
        change("empty", "me", { field: "removed" }),
      ],
    );
    expect(projects.map((p) => [p.id, p.openCount, p.needsMyConfirmation])).toEqual([
      ["waiting", 1, true],
      ["said no", 0, false],
      ["confirmed", 0, false],
      ["empty", 0, false],
    ]);
  });

  it("lists what others said no to in the projects I lead", () => {
    const no = { refused: true };
    const { refusals } = buildDashboard(
      "me",
      [project("led", "2026-04-01"), project("joined")],
      [task("1", "led"), task("submitted", "led", { status: "submitted" }), task("approved", "led", { status: "approved" })],
      [
        { project_id: "led", user_id: "me", role: "leader", profiles: { name: "Me" } },
        { project_id: "led", user_id: "ben", role: "member", profiles: { name: "Ben" } },
        { project_id: "joined", user_id: "me", role: "member", profiles: { name: "Me" } },
        { project_id: "joined", user_id: "ben", role: "leader", profiles: { name: "Ben" } },
      ],
      [
        change("led", "ben", no),
        change("led", "me", no),
        change("led", "ben", { field: "hours" }),
        change("led", "ben", { ...no, task_id: "submitted" }),
        change("led", "ben", { ...no, task_id: "approved" }),
        change("joined", "ben", no),
      ],
    );
    expect(refusals).toEqual([
      {
        project_id: "led",
        project: "Project led",
        task_id: "1",
        user_id: "ben",
        who: "Ben",
        field: "owner",
        title: "Poster",
        from: "Ben",
        to: "Me",
      },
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
