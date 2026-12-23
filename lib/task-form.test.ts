import { describe, expect, it } from "vitest";
import { parseHours, parseTaskForm } from "./task-form";

function parse(changes: Record<string, string> = {}) {
  const form = new FormData();
  const fields = {
    title: " Poster ",
    size: "M",
    difficulty: "hard",
    deadline: "2026-03-10T10:15",
    ...changes,
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return parseTaskForm(form);
}

describe("parseTaskForm", () => {
  it("returns database arguments with the estimate and a UTC deadline, even a past one", () => {
    expect(parse()).toEqual({
      ok: true,
      args: {
        p_title: "Poster",
        p_size: "M",
        p_difficulty: "hard",
        p_estimated_hours: 3.75,
        p_deadline: "2026-03-10T02:15:00.000Z",
      },
    });
  });

  it.each([
    [{ title: "  " }, "title_invalid"],
    [{ title: "x".repeat(121) }, "title_invalid"],
    [{ size: "XL" }, "size_invalid"],
    [{ size: "toString" }, "size_invalid"],
    [{ difficulty: "" }, "difficulty_invalid"],
    [{ deadline: "2026-02-30T10:00" }, "deadline_invalid"],
  ])("rejects %j", (changes, error) => {
    expect(parse(changes)).toEqual({ ok: false, errors: [error] });
  });
});

describe("parseHours", () => {
  it.each([
    ["3", 3],
    [" 2.25 ", 2.25],
    ["9", 9],
    ["", null],
    ["-1", null],
    ["1e1", null],
    ["two", null],
  ])("reads %j as %j", (value, hours) => {
    expect(parseHours(value)).toBe(hours);
  });
});
