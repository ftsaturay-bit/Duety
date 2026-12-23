"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { parseProjectForm, type ProjectFormError } from "@/lib/project-form";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function confirmAge(formData: FormData) {
  const next = safeNext(String(formData.get("next") ?? ""));
  const retry = (error: string) => `/welcome?error=${error}&next=${encodeURIComponent(next)}`;
  if (formData.get("age") !== "yes") redirect(retry("age"));

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");

  const { error } = await supabase
    .from("profiles")
    .update({ age_confirmed_at: new Date().toISOString() })
    .eq("id", data.claims.sub);
  if (error) redirect(retry("save"));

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
  redirect(`/projects/${id}`);
}

// The actions below run from ActionForm and return an error message to show.
const tryAgain = "That didn't work. Please try again.";

export async function acceptInvite(_previous: string, formData: FormData): Promise<string> {
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("accept_invite", {
    p_token: String(formData.get("token") ?? ""),
  });
  if (error) return tryAgain;
  redirect(`/projects/${id}`);
}

export async function leaveProject(_previous: string, formData: FormData): Promise<string> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_project", {
    p_project_id: String(formData.get("project_id") ?? ""),
  });
  if (error) return tryAgain;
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
