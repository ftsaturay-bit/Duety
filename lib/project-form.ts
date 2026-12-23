import { manilaToUtc } from "./time";

// Same names as the errors create_project raises in the database.
export type ProjectFormError =
  | "name_invalid"
  | "deadline_invalid"
  | "prof_email_invalid"
  | "approval_invalid";

// Checks the create form. Fields: name, final_deadline (datetime-local, read as
// Philippine time), prof_email, approval_mode, approval_count (count mode only).
// `args` can go straight to supabase.rpc("create_project", args).
export function parseProjectForm(form: FormData) {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const errors: ProjectFormError[] = [];

  const name = text("name");
  if (!name || name.length > 120) errors.push("name_invalid");

  const deadline = manilaToUtc(text("final_deadline"));
  if (!deadline || Date.parse(deadline) <= Date.now()) errors.push("deadline_invalid");

  const email = text("prof_email");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push("prof_email_invalid");
  }

  const mode = text("approval_mode");
  // Other modes ignore the number, since its field may still be filled in.
  const count = mode === "count" ? text("approval_count") : null;
  if (
    !["leader", "majority", "count"].includes(mode) ||
    (count !== null && !/^[1-9]\d{0,2}$/.test(count))
  ) {
    errors.push("approval_invalid");
  }

  if (errors.length > 0 || !deadline) return { ok: false as const, errors };
  return {
    ok: true as const,
    args: {
      p_name: name,
      p_final_deadline: deadline,
      p_prof_email: email,
      p_approval_mode: mode,
      p_approval_count: count === null ? null : Number(count),
    },
  };
}
