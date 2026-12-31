"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseProjectForm, parseSettingsForm, type ProjectFormError } from "@/lib/project-form";
import { linkError } from "@/lib/proof";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { parseHours, parseTaskForm } from "@/lib/task-form";

export async function signOut() {
  const supabase = await createClient();
  // "local" ends only this browser's session. The default signs out every device.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

// Runs from ActionForm on /welcome. Fields: next, name and age.
export async function finishWelcome(_previous: string, formData: FormData): Promise<string> {
  const next = safeNext(String(formData.get("next") ?? ""));
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 80) return "Enter your name, up to 80 characters.";
  if (formData.get("age") !== "yes") return "Please tick the box to continue.";

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");

  const { error } = await supabase
    .from("profiles")
    .update({ name, age_confirmed_at: new Date().toISOString() })
    .eq("id", data.claims.sub);
  if (error) return "We couldn't save that. Please try again.";

  redirect(next);
}

export type CreateProjectState = (ProjectFormError | "failed")[];

const projectErrors = ["name_invalid", "deadline_invalid", "prof_email_invalid", "approval_invalid"];

export async function createProject(
  _previous: CreateProjectState,
  formData: FormData,
): Promise<CreateProjectState> {
  const form = parseProjectForm(formData);
  if (!form.ok) return form.errors;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_project", form.args);
  if (error) {
    return [projectErrors.includes(error.message) ? (error.message as ProjectFormError) : "failed"];
  }
  refreshSidebar();
  redirect(`/projects/${id}`);
}

// The sidebar lists projects and stays on screen between pages, so it has to
// be told when the list changes.
function refreshSidebar() {
  revalidatePath("/", "layout");
}

// The actions below run from ActionForm and return an error message to show.
const tryAgain = "That didn't work. Please try again.";

export async function acceptInvite(_previous: string, formData: FormData): Promise<string> {
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("accept_invite", {
    p_token: String(formData.get("token") ?? ""),
  });
  if (error) return tryAgain;
  refreshSidebar();
  redirect(`/projects/${id}`);
}

export async function leaveProject(_previous: string, formData: FormData): Promise<string> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_project", {
    p_project_id: String(formData.get("project_id") ?? ""),
  });
  if (error) return tryAgain;
  refreshSidebar();
  redirect("/");
}

export async function setJobTitle(_previous: string, formData: FormData): Promise<string> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_job_title", {
    p_member_id: String(formData.get("member_id") ?? ""),
    p_job_title: String(formData.get("job_title") ?? ""),
  });
  if (error) return tryAgain;
  refresh();
  return "";
}

// Error names raised by the task, plan and settings functions in the database.
const messages: Record<string, string> = {
  not_leader: "Only the leader can do this.",
  not_a_member: "Only members of this project can do this.",
  title_invalid: "Enter a title of up to 120 characters.",
  size_invalid: "Choose a size.",
  difficulty_invalid: "Choose a difficulty.",
  deadline_invalid: "Enter a deadline in the future.",
  deadline_after_final: "The task deadline can't be after the project's final deadline.",
  deadline_before_tasks: "A task is due after that date. Move the task's deadline first.",
  hours_invalid: "Enter the hours as a number above 0.",
  hours_over_limit: "A task can't be more than 8 hours. Split it into smaller tasks.",
  last_safe_start_passed:
    "There isn't enough time left to finish this before its deadline. Split the task or move the deadline.",
  owner_not_member: "That person is not an active member of this project.",
  task_not_open: "Someone else already has this task.",
  task_locked: "This task was submitted, approved or removed, so it can't be changed.",
  task_not_removed: "This task is already back on the list.",
  changes_outdated: "The tasks changed while you were looking. Check the new version and answer again.",
  answers_invalid: "We couldn't read your answers. Reload the page and try again.",
  no_tasks: "Add at least one task before agreeing on the tasks.",
  prof_email_invalid: "Enter a valid email for your prof.",
  approval_invalid: "Choose how finished work gets approved.",
  not_task_owner: "Only the person doing this task can submit it.",
  items_invalid: "We couldn't read your files and links. Reload the page and try again.",
  items_count_invalid: "Add 1 to 10 files or links.",
  link_invalid: linkError,
  file_invalid: "One of your files didn't upload properly. Remove it and add it again.",
  review_ended: "The 24 hours to review this work are over, so it was approved automatically.",
  work_outdated: "A newer version was submitted while you were looking. Check it, then answer again.",
  work_decided: "This work was already approved or sent back.",
  cannot_vote: "You can't review this work.",
  choice_invalid: "Choose to approve or to ask for changes.",
  reason_invalid: "Say what needs to change, in up to 1,000 characters.",
};

// The person answered an old version, so show the new one with the message.
const outdated = ["changes_outdated", "work_outdated", "work_decided", "review_ended"];

async function callAndRefresh(name: string, args: Record<string, unknown>): Promise<string> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(name, args);
  if (error) {
    // Nothing approves work on its own when the 24 hours end, so do it now.
    if (error.message === "review_ended") await supabase.rpc("check_waiting_work");
    if (outdated.includes(error.message)) refresh();
    return messages[error.message] ?? tryAgain;
  }
  refresh();
  return "";
}

const allMessages = (errors: string[]) => errors.map((error) => messages[error]).join(" ");

// Fields: project_id, owner (a user id, or empty to leave it open), and the
// ones parseTaskForm reads.
export async function createTask(_previous: string, formData: FormData): Promise<string> {
  const form = parseTaskForm(formData);
  if (!form.ok) return allMessages(form.errors);
  return callAndRefresh("create_task", {
    p_project_id: String(formData.get("project_id") ?? ""),
    p_owner: String(formData.get("owner") ?? "") || null,
    ...form.args,
  });
}

// Fields: task_id and the ones parseTaskForm reads.
export async function updateTask(_previous: string, formData: FormData): Promise<string> {
  const form = parseTaskForm(formData);
  if (!form.ok) return allMessages(form.errors);
  return callAndRefresh("update_task", {
    p_task_id: String(formData.get("task_id") ?? ""),
    ...form.args,
  });
}

export async function setTaskHours(_previous: string, formData: FormData): Promise<string> {
  return callAndRefresh("set_task_hours", {
    p_task_id: String(formData.get("task_id") ?? ""),
    p_hours: parseHours(String(formData.get("hours") ?? "")),
  });
}

export async function assignTask(_previous: string, formData: FormData): Promise<string> {
  return callAndRefresh("assign_task", {
    p_task_id: String(formData.get("task_id") ?? ""),
    p_owner: String(formData.get("owner") ?? "") || null,
  });
}

export async function pickTask(_previous: string, formData: FormData): Promise<string> {
  return callAndRefresh("pick_task", { p_task_id: String(formData.get("task_id") ?? "") });
}

export async function removeTask(_previous: string, formData: FormData): Promise<string> {
  return callAndRefresh("remove_task", { p_task_id: String(formData.get("task_id") ?? "") });
}

export async function restoreTask(_previous: string, formData: FormData): Promise<string> {
  return callAndRefresh("restore_task", { p_task_id: String(formData.get("task_id") ?? "") });
}

// Fields: project_id and answers (JSON of toAnswers for the rows on screen).
// The database checks the answers themselves.
export async function answerPlanChanges(_previous: string, formData: FormData): Promise<string> {
  let answers: unknown;
  try {
    answers = JSON.parse(String(formData.get("answers") ?? ""));
  } catch {
    return messages.answers_invalid;
  }
  return callAndRefresh("answer_plan_changes", {
    p_project_id: String(formData.get("project_id") ?? ""),
    p_answers: answers,
  });
}

// Fields: task_id and items, a JSON list of 1 to 10 { kind: "link", url } or
// { kind: "file", storage_path }. Files are already uploaded, to a proofPath.
// The database checks the items themselves.
export async function submitWork(_previous: string, formData: FormData): Promise<string> {
  let items: unknown;
  try {
    items = JSON.parse(String(formData.get("items") ?? ""));
  } catch {
    return messages.items_invalid;
  }
  const error = await callAndRefresh("submit_work", {
    p_task_id: String(formData.get("task_id") ?? ""),
    p_items: items,
  });
  // The last version was approved, or the task removed, in the meantime.
  if (error === messages.task_locked) refresh();
  return error;
}

// Fields: task_id, submitted_at, choice ("approve" or "changes") and reason.
// submitted_at stays the text the database gave: a Date would cut its
// microseconds, and the vote would always count as outdated.
export async function castVote(_previous: string, formData: FormData): Promise<string> {
  return callAndRefresh("cast_vote", {
    p_task_id: String(formData.get("task_id") ?? ""),
    p_submitted_at: String(formData.get("submitted_at") ?? ""),
    p_choice: String(formData.get("choice") ?? ""),
    // Forms send each new line as two characters, which would count twice.
    p_reason: String(formData.get("reason") ?? "").replaceAll("\r\n", "\n"),
  });
}

// Fields: project_id and the ones parseSettingsForm reads.
export async function updateProjectSettings(
  _previous: string,
  formData: FormData,
): Promise<string> {
  const form = parseSettingsForm(formData);
  if (!form.ok) return allMessages(form.errors);
  return callAndRefresh("update_project_settings", {
    p_project_id: String(formData.get("project_id") ?? ""),
    ...form.args,
  });
}
