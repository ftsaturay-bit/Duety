import { manilaToUtc } from "./time";

// Same names as the errors create_project raises in the database.
export type ProjectFormError =
  | "name_invalid"
  | "deadline_invalid"
  | "prof_email_invalid"
  | "approval_invalid";

// Checks the settings form. Fields: final_deadline (datetime-local, read as
// Philippine time), prof_email, approval_mode, approval_count (count mode only).
// A past deadline is left to update_project_settings unless requireFuture is
// set, because the leader may keep one that has already passed.
export function parseSettingsForm(form: FormData, requireFuture = false) {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const errors: ProjectFormError[] = [];

  const deadline = manilaToUtc(text("final_deadline"));
  if (!deadline || (requireFuture && Date.parse(deadline) <= Date.now())) {
    errors.push("deadline_invalid");
  }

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
      p_final_deadline: deadline,
      p_prof_email: email,
      p_approval_mode: mode,
      p_approval_count: count === null ? null : Number(count),
    },
  };
}

// Checks the create form: the settings plus a name. `args` can go straight to
// supabase.rpc("create_project", args).
export function parseProjectForm(form: FormData) {
  const settings = parseSettingsForm(form, true);
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 120) {
    const errors: ProjectFormError[] = ["name_invalid"];
    return { ok: false as const, errors: settings.ok ? errors : errors.concat(settings.errors) };
  }
  if (!settings.ok) return settings;
  return { ok: true as const, args: { p_name: name, ...settings.args } };
}
