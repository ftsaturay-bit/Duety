import { expect, it } from "vitest";
import { describeNotice, groupNotices, whyOutdated, type Notice } from "./notices";

const task = {
  title: "Poster",
  agreed_hours: 3,
  deadline: "2026-03-10T12:00:00Z",
  status: "assigned",
  current_owner: "me",
};
const before = Date.parse("2026-03-10T09:00:00Z"); // after the last safe start, before the deadline
// Some Node versions put a narrow space before PM.
const text = (kind: Notice["kind"], t = task, now = before) => {
  const { title, detail } = describeNotice(kind, t, now);
  return `${title} ${detail}`.replace(/\s/g, " ");
};
const rest = "It takes about 3 hours and is due Mar 10, 2026, 8:00 PM.";

it("names the task, the hours and the due time in Philippine time", () => {
  expect(text("nudge")).toBe(`It's a good time to start Poster. ${rest}`);
  expect(text("group_alert")).toBe(`Poster isn't finished yet. ${rest}`);
  expect(text("at_risk")).toBe(`Poster is at risk of being late. ${rest}`);
});

it("says when nobody has picked the task", () => {
  const open = { ...task, status: "open" };
  expect(text("group_alert", open)).toBe(`Nobody has picked Poster yet. ${rest}`);
  expect(text("at_risk", open)).toBe(`Poster is at risk of being late. Nobody has picked it yet. ${rest}`);
});

it("says late after the deadline, whatever the warning was", () => {
  expect(text("nudge", task, Date.parse(task.deadline))).toBe("Poster is late. It was due Mar 10, 2026, 8:00 PM.");
});

it("never calls finished work late", () => {
  for (const status of ["submitted", "approved", "removed"]) {
    const { title, late } = describeNotice("group_alert", { ...task, status }, Date.parse(task.deadline) + 1);
    expect([title, late]).toEqual(["Poster isn't finished yet.", false]);
  }
});

it("knows when a warning no longer matters", () => {
  const why = (kind: Notice["kind"], change = {}, user = "me") =>
    whyOutdated(kind, { ...task, ...change }, user, before);
  expect(why("nudge")).toBeNull();
  expect(why("group_alert", {}, "you")).toBeNull();
  expect(why("at_risk")).toBeNull();
  expect(why("at_risk", { status: "changes_requested" })).toBeNull();
  expect(why("at_risk", { status: "submitted" })).toBe("Submitted since then");
  expect(why("nudge", { status: "approved" })).toBe("Approved since then");
  expect(why("group_alert", { status: "removed" })).toBe("Removed since then");
  expect(why("nudge", {}, "you")).toBe("Not your task anymore");
  // The last safe start is 10 days away, then 47 hours, then 25 hours.
  expect(why("at_risk", { deadline: "2026-03-20T12:00:00Z" })).toBe("Not at risk anymore");
  expect(why("nudge", { deadline: "2026-03-20T12:00:00Z" })).toBe("There's more time now");
  expect(why("group_alert", { deadline: "2026-03-20T12:00:00Z" })).toBe("There's more time now");
  expect(why("nudge", { deadline: "2026-03-12T11:45:00Z" })).toBeNull();
  expect(why("group_alert", { deadline: "2026-03-11T13:45:00Z" })).toBe("There's more time now");
});

it("splits by Philippine day", () => {
  const row = (id: string, created_at: string) => ({ id, created_at }) as Notice;
  const days = groupNotices([row("b", "2026-03-10T08:40:00Z"), row("a", "2026-03-09T15:00:00Z")], before);
  expect(days.map(({ day, items }) => `${day} ${items[0].row.id} ${items[0].time.replace(/\s/g, " ")}`)).toEqual([
    "today b 20 min ago",
    "yesterday a 11:00 PM",
  ]);
});
