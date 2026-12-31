import type { SupabaseClient } from "@supabase/supabase-js";
import { formatManilaDay, formatManilaTime, timeAgo } from "./time";

export type Activity = {
  id: string;
  action: string;
  occurred_at: string;
  actor_id: string | null;
  details: { to?: string | null };
  projects?: { name: string } | null; // left out inside a project
  profiles: { name: string } | null; // who did it
  tasks: { title: string } | null;
};

// One page of a project's log, newest first, starting after the `before` row.
// `more` says whether older rows are left. Null if it couldn't load.
export async function loadActivity(
  supabase: SupabaseClient,
  projectId: string,
  before?: { occurred_at: string; seq: number },
) {
  const size = 30;
  let query = supabase
    .from("activity_log")
    .select("id, seq, action, occurred_at, actor_id, details, profiles(name), tasks(title)")
    .eq("project_id", projectId)
    .order("occurred_at", { ascending: false })
    .order("seq", { ascending: false })
    .limit(size + 1);
  if (before) {
    const at = `"${before.occurred_at}"`;
    query = query.or(`occurred_at.lt.${at},and(occurred_at.eq.${at},seq.lt.${before.seq})`);
  }
  const { data } = await query;
  if (!data) return null;
  return {
    rows: data.slice(0, size) as unknown as (Activity & { seq: number })[],
    more: data.length > size,
    now: Date.now(),
  };
}

// One activity log row in plain words, or null if there's nothing to say.
export function describeActivity(row: Activity, userId: string): string | null {
  const who = row.actor_id === userId ? "You" : (row.profiles?.name ?? "Someone");
  const task = row.tasks?.title ?? "a task";

  switch (row.action) {
    case "project_created":
      return `${who} created the project`;
    case "invite_opened":
      return `${who} opened the invite`;
    case "invite_accepted":
      return `${who} joined`;
    case "member_rejoined":
      return `${who} rejoined`;
    case "member_left":
      return `${who} left`;
    case "job_title_changed":
      return `${who} changed a job title`;
    case "project_settings_changed":
      return `${who} changed the project settings`;
    case "task_created":
      return `${who} added ${task}`;
    case "task_updated":
      return `${who} edited ${task}`;
    case "task_hours_changed":
      return `${who} changed the hours for ${task}`;
    case "task_assigned":
      return row.details.to ? `${who} assigned ${task}` : `${who} opened ${task} for anyone to pick`;
    case "task_picked":
      return `${who} picked ${task}`;
    case "task_removed":
      return `${who} removed ${task}`;
    case "task_restored":
      return `${who} brought back ${task}`;
    case "task_released":
      return `${task} is open to pick again`;
    case "member_confirmed_plan":
      return `${who} agreed on the tasks`;
    case "plan_confirmed":
      return "The group agreed on the tasks";
    case "plan_reopened":
      return "The group needs to agree on the tasks again";
    case "work_submitted":
      return `${who} submitted ${task}`;
    // Only a leader who decides alone is named. Votes are secret.
    case "work_approved":
      return row.actor_id ? `${who} approved ${task}` : `${task} was approved`;
    case "work_changes_requested":
      return row.actor_id ? `${who} asked for changes to ${task}` : `${task} needs changes`;
    case "work_auto_approved":
      return `${task} was approved automatically after 24 hours`;
    // From the timer, so nobody is named.
    case "task_group_alert":
      return `${task} isn't finished yet`;
    case "task_at_risk":
      return `${task} is at risk of being late`;
    default:
      return null;
  }
}

// The log split by day, newest first. The same thing done several times in a row
// becomes one row with a count, showing the latest time.
export function groupActivity(rows: Activity[], userId: string, now: number) {
  const days: { day: string; items: { row: Activity; text: string; count: number; time: string }[] }[] = [];
  for (const row of rows) {
    const text = describeActivity(row, userId);
    if (!text) continue;
    const day = formatManilaDay(row.occurred_at, now);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    const { items } = days.at(-1)!;
    const last = items.at(-1);
    if (last?.text === text && last.row.actor_id === row.actor_id && last.row.projects?.name === row.projects?.name) {
      last.count++;
    } else {
      const time = day === "today" ? timeAgo(row.occurred_at, now) : formatManilaTime(row.occurred_at);
      items.push({ row, text, count: 1, time });
    }
  }
  return days;
}
