import { difficultyFactor, estimateHours, sizeHours, type Difficulty, type Size } from "./estimate";
import { manilaToUtc } from "./time";

// Same names as the errors create_task and update_task raise in the database.
export type TaskFormError =
  | "title_invalid"
  | "size_invalid"
  | "difficulty_invalid"
  | "deadline_invalid";

// Checks the task form. Fields: title, size, difficulty, deadline
// (datetime-local, read as Philippine time). `args` holds what create_task and
// update_task share. A past deadline is left to the database, because an edit
// may keep one that has already passed.
export function parseTaskForm(form: FormData) {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const errors: TaskFormError[] = [];

  const title = text("title");
  if (!title || title.length > 120) errors.push("title_invalid");

  const size = text("size");
  if (!Object.hasOwn(sizeHours, size)) errors.push("size_invalid");

  const difficulty = text("difficulty");
  if (!Object.hasOwn(difficultyFactor, difficulty)) errors.push("difficulty_invalid");

  const deadline = manilaToUtc(text("deadline"));
  if (!deadline) errors.push("deadline_invalid");

  if (errors.length > 0) return { ok: false as const, errors };
  return {
    ok: true as const,
    args: {
      p_title: title,
      p_size: size,
      p_difficulty: difficulty,
      p_estimated_hours: estimateHours(size as Size, difficulty as Difficulty),
      p_deadline: deadline,
    },
  };
}

// Hours typed by a member, e.g. "2.5". Null if it isn't a plain number.
// The database checks the limits.
export function parseHours(value: string): number | null {
  return /^\d{1,3}(\.\d{1,2})?$/.test(value.trim()) ? Number(value) : null;
}
