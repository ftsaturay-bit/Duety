import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeActivity, groupActivity, type Activity } from "./activity";

const row = (changes: Partial<Activity>): Activity => ({
  id: "1",
  action: "task_picked",
  occurred_at: "2026-03-10T12:00:00Z",
  actor_id: "ben",
  details: {},
  projects: { name: "Science fair" },
  profiles: { name: "Ben" },
  tasks: { title: "Poster" },
  ...changes,
});

describe("describeActivity", () => {
  it("names the person, or says You", () => {
    expect(describeActivity(row({}), "me")).toBe("Ben picked Poster");
    expect(describeActivity(row({}), "ben")).toBe("You picked Poster");
  });

  it("tells assigning apart from opening a task up", () => {
    expect(describeActivity(row({ action: "task_assigned", details: { to: "me" } }), "me")).toBe(
      "Ben assigned Poster",
    );
    expect(describeActivity(row({ action: "task_assigned", details: { to: null } }), "me")).toBe(
      "Ben opened Poster for anyone to pick",
    );
  });

  it("skips actions it doesn't know", () => {
    expect(describeActivity(row({ action: "something_new" }), "me")).toBeNull();
  });

  it("has words for every action the database logs", () => {
    const folder = "supabase/migrations/";
    const sql = readdirSync(folder)
      .map((file) => readFileSync(folder + file, "utf8"))
      .join("\n");
    const actions = new Set(
      sql.match(
        /'(project|invite|member|job_title|task|plan)_(created|opened|accepted|rejoined|left|changed|updated|hours_changed|assigned|picked|removed|restored|released|confirmed|confirmed_plan|reopened|settings_changed)'/g,
      ),
    );
    expect(actions.size).toBe(18);
    for (const action of actions) {
      expect(describeActivity(row({ action: action.slice(1, -1) }), "me"), action).not.toBeNull();
    }
  });
});

describe("groupActivity", () => {
  const now = Date.parse("2026-03-10T14:00:00Z"); // 10 PM in the Philippines

  it("splits rows by day in Philippine time", () => {
    const days = groupActivity(
      [
        row({ occurred_at: "2026-03-10T12:00:00Z" }),
        row({ occurred_at: "2026-03-09T16:30:00Z" }), // 12:30 AM on the 10th
        row({ occurred_at: "2026-03-09T12:00:00Z" }),
        row({ occurred_at: "2026-03-01T12:00:00Z" }),
      ],
      "me",
      now,
    );
    expect(days.map(({ day, items }) => [day, items.length])).toEqual([
      ["today", 1],
      ["yesterday", 1],
      ["Mar 1", 1],
    ]);
    expect(days[0].items[0]).toMatchObject({ count: 2, time: "2 hr ago" });
    expect(days[1].items[0].time).toMatch(/^8:00.PM$/i);
  });

  it("merges only the same thing in a row by the same person in the same project", () => {
    const [{ items }] = groupActivity(
      [
        row({}),
        row({}),
        row({ action: "task_updated" }),
        row({}),
        row({ projects: { name: "Play" } }),
        row({ projects: { name: "Play" }, actor_id: "other-ben" }),
      ],
      "me",
      now,
    );
    expect(items.map((item) => item.count)).toEqual([2, 1, 1, 1, 1]);
  });

  it("leaves out days with nothing to say", () => {
    expect(groupActivity([row({ action: "something_new" })], "me", now)).toEqual([]);
  });
});

describe("describeActivity for submitted work", () => {
  const text = (action: string, changes: Partial<Activity> = {}) =>
    describeActivity(row({ action, ...changes }), "me");
  const nobody = { actor_id: null, profiles: null };

  it("names who submitted, and the leader who decided", () => {
    expect(text("work_submitted")).toBe("Ben submitted Poster");
    expect(text("work_approved")).toBe("Ben approved Poster");
    expect(text("work_changes_requested", { actor_id: "me" })).toBe("You asked for changes to Poster");
  });

  it("says only what happened when the group decided", () => {
    expect(text("work_approved", nobody)).toBe("Poster was approved");
    expect(text("work_changes_requested", nobody)).toBe("Poster needs changes");
    expect(text("work_auto_approved", nobody)).toBe("Poster was approved automatically after 24 hours");
  });
});

it("describes a warning without naming anyone", () => {
  const warning = (action: string) =>
    describeActivity(row({ action, actor_id: null, profiles: null }), "me");
  expect(warning("task_group_alert")).toBe("Poster isn't finished yet");
  expect(warning("task_at_risk")).toBe("Poster is at risk of being late");
});
