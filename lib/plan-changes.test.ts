import { describe, expect, it } from "vitest";
import {
  changeText,
  countAgreedBefore,
  describeChange,
  groupByTask,
  stillAsked,
  toAnswers,
  waitingRows,
  withoutTasks,
  type PlanChange,
} from "./plan-changes";

const change = (changes: Partial<PlanChange>): PlanChange => ({
  project_id: "a",
  user_id: "me",
  task_id: "1",
  title: "Poster",
  field: "owner",
  old_value: null,
  new_value: "ben",
  refused: false,
  first_time: false,
  ...changes,
});
const show = (changes: Partial<PlanChange>) =>
  describeChange(change(changes), { ben: "Ben" }, Date.parse("2026-05-01T04:00:00Z"));

describe("describeChange", () => {
  it("names owners, or says Open or Member", () => {
    expect(show({})).toEqual({ title: "Poster", from: "Open", to: "Ben" });
    expect(show({ old_value: "gone", new_value: null })).toMatchObject({ from: "Member", to: "Open" });
  });

  it("shows the exact hours people say yes to", () => {
    expect(show({ field: "hours", old_value: "0.75", new_value: "3" })).toMatchObject({
      from: "45 minutes",
      to: "3 hours",
    });
    expect(show({ field: "hours", old_value: "1", new_value: "2.25" })).toMatchObject({
      from: "1 hour",
      to: "2.25 hours",
    });
  });

  it("shows deadlines in Philippine time", () => {
    const { from, to } = show({
      field: "deadline",
      old_value: "2026-05-01T12:00:00.000000Z",
      new_value: "2026-05-01T16:30:00.000000Z",
    });
    expect(from).toMatch(/^today, 8:00\sPM$/i);
    expect(to).toMatch(/^tomorrow, 12:30\sAM$/i);
  });

  it("splits added and removed tasks into parts", () => {
    const json = '{"owner": null, "hours": 2.25, "deadline": "2026-05-01T12:00:00.000000Z"}';
    const parts = { owner: "Open", hours: "2.5 hours", deadline: expect.stringMatching(/^today, 8:00/) };
    expect(show({ field: "added", new_value: json })).toEqual({ title: "Poster", from: null, to: parts });
    expect(show({ field: "removed", old_value: json, new_value: "removed" })).toEqual({
      title: "Poster",
      from: parts,
      to: null,
    });
  });
});

it("changeText puts a change on one line", () => {
  const task = { owner: "Ben", hours: "3 hours", deadline: "Jan 6, 8:00 PM" };
  expect(changeText("hours", { from: "3 hours", to: "4 hours" })).toBe("3 hours → 4 hours");
  expect(changeText("deadline", { from: "Jan 8, 8:00 PM", to: "Jan 7, 8:00 PM" })).toBe("Due Jan 8 → Jan 7");
  expect(changeText("deadline", { from: "Jan 8, 8:00 PM", to: "Jan 8, 9:00 PM" })).toBe(
    "Due Jan 8, 8:00 PM → Jan 8, 9:00 PM",
  );
  expect(changeText("removed", { from: task, to: null })).toBe("Removed");
  expect(changeText("added", { from: null, to: task })).toBe("New task for Ben");
  expect(changeText("added", { from: null, to: { ...task, owner: "Open" } })).toBe(
    "New task, open to pick",
  );
});

it("groupByTask puts everyone's answers with the task", () => {
  const people = ["me", "ana", "cora", "dan"];
  const rows = [
    change({ user_id: "cora", old_value: "x", refused: true }),
    change({ field: "hours" }),
    change({}),
    change({ user_id: "cora", task_id: "2", title: "Script" }),
    change({ user_id: "dan", field: "added", first_time: true }),
    change({ user_id: "dan", task_id: "3", field: "added", first_time: true }),
  ];
  const [poster, script, ...rest] = groupByTask(rows, people, "me");

  expect(rest).toEqual([]); // what only a first-timer sees isn't a change
  expect(poster).toMatchObject({ agreed: ["ana"], disagreed: ["cora"], waiting: ["me", "dan"] });
  expect(poster.shown).toEqual([rows[1], rows[2]]);
  expect(script).toMatchObject({ mine: [], shown: [rows[3]], agreed: ["me", "ana"], waiting: ["cora", "dan"] });
});

it("waitingRows leaves out tasks that were already answered", () => {
  const no = change({ task_id: "1", refused: true });
  const [hours, owner] = [change({ task_id: "2", field: "hours" }), change({ task_id: "2", refused: true })];
  const report = change({ task_id: "3" });

  expect(waitingRows([[no], [hours, owner], [report]], [])).toEqual([[hours, owner], [report]]);
  expect(waitingRows([[no], [hours, owner], [report]], [report])).toEqual([[hours, owner]]);
  expect(waitingRows([[no]], [])).toEqual([]);
  // A newer value of the same field needs its own answer.
  expect(waitingRows([[report]], [{ ...report, new_value: "cora" }])).toEqual([[report]]);
});

it("withoutTasks drops a waiting yes once the task gets another answer", () => {
  const [poster, report] = [change({ task_id: "1", field: "hours" }), change({ task_id: "2" })];
  expect(withoutTasks([poster, report], [change({ task_id: "1" })])).toEqual([report]);
});

it("stillAsked drops a yes to a version that has changed since", () => {
  const old = change({ field: "hours", new_value: "4" });
  const now = { ...old, new_value: "5" };
  const other = change({ task_id: "2" });
  expect(stillAsked([old, now, other], [now, other])).toEqual([now, other]);
});

it("countAgreedBefore counts others who ever agreed, once each", () => {
  const rows = [
    change({ user_id: "ben" }),
    change({ user_id: "ben", field: "hours" }),
    change({ user_id: "me" }),
    change({ user_id: "dan", field: "added", first_time: true }),
  ];
  expect(countAgreedBefore(rows, ["me", "ana"], "me")).toBe(2);
});

it("toAnswers sends new_value back unchanged", () => {
  expect(toAnswers([change({ new_value: null }), change({ field: "hours", new_value: "2.5" })], false)).toEqual([
    { task_id: "1", field: "owner", new_value: null, agree: false },
    { task_id: "1", field: "hours", new_value: "2.5", agree: false },
  ]);
});
