import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeActivity, type Activity } from "./activity";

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
