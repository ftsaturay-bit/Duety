import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseProjectForm, parseSettingsForm } from "./project-form";

function parse(changes: Record<string, string> = {}) {
  const form = new FormData();
  const fields = {
    name: " Science fair ",
    final_deadline: "2026-03-10T10:15",
    prof_email: " prof@example.test ",
    approval_mode: "majority",
    ...changes,
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return parseProjectForm(form);
}

describe("parseProjectForm", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-03-10T02:00:00Z"); // 10:00 AM in Manila
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("trims and returns create_project arguments with a UTC deadline", () => {
    expect(parse()).toEqual({
      ok: true,
      args: {
        p_name: "Science fair",
        p_final_deadline: "2026-03-10T02:15:00.000Z",
        p_prof_email: "prof@example.test",
        p_approval_mode: "majority",
        p_approval_count: null,
      },
    });
  });

  it("keeps the number only in count mode", () => {
    expect(parse({ approval_mode: "count", approval_count: "2" })).toMatchObject({
      args: { p_approval_count: 2 },
    });
    expect(parse({ approval_count: "2" })).toMatchObject({ args: { p_approval_count: null } });
  });

  it.each([
    [{ name: "  " }, "name_invalid"],
    [{ name: "x".repeat(121) }, "name_invalid"],
    [{ final_deadline: "2026-03-10T10:00" }, "deadline_invalid"],
    [{ final_deadline: "" }, "deadline_invalid"],
    [{ prof_email: "prof@school" }, "prof_email_invalid"],
    [{ approval_mode: "nobody" }, "approval_invalid"],
    [{ approval_mode: "count" }, "approval_invalid"],
    [{ approval_mode: "count", approval_count: "0" }, "approval_invalid"],
    [{ approval_mode: "count", approval_count: "1.5" }, "approval_invalid"],
  ])("rejects %j", (changes, error) => {
    expect(parse(changes)).toEqual({ ok: false, errors: [error] });
  });

  it("reports every problem at once", () => {
    expect(parseProjectForm(new FormData())).toEqual({
      ok: false,
      errors: ["name_invalid", "deadline_invalid", "prof_email_invalid", "approval_invalid"],
    });
  });

  it("lets the settings form keep a deadline that has passed, but not a broken one", () => {
    const form = new FormData();
    form.set("final_deadline", "2026-03-01T10:00");
    form.set("prof_email", "prof@example.test");
    form.set("approval_mode", "leader");
    expect(parseSettingsForm(form)).toEqual({
      ok: true,
      args: {
        p_final_deadline: "2026-03-01T02:00:00.000Z",
        p_prof_email: "prof@example.test",
        p_approval_mode: "leader",
        p_approval_count: null,
      },
    });
    form.set("final_deadline", "soon");
    expect(parseSettingsForm(form)).toEqual({ ok: false, errors: ["deadline_invalid"] });
  });
});
