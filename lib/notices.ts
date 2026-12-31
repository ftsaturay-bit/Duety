import type { SupabaseClient } from "@supabase/supabase-js";
import { describeHours, lastSafeStart } from "./estimate";
import { formatManila, formatManilaDay, formatManilaTime, timeAgo } from "./time";

export type NoticeKind = "nudge" | "group_alert" | "at_risk";

type NoticeTask = {
  title: string;
  agreed_hours: number;
  deadline: string;
  status: string;
  current_owner: string | null;
};

export type Notice = {
  id: string;
  kind: NoticeKind;
  created_at: string;
  read_at: string | null;
  project_id: string;
  projects: { name: string } | null;
  tasks: NoticeTask;
};

// The newest 30 warnings of the signed-in person, or null if they couldn't load.
// The same order as in mark_notices_read.
export async function loadNotices(supabase: SupabaseClient) {
  const { data } = await supabase
    .from("notices")
    .select(
      "id, kind, created_at, read_at, project_id, projects(name), tasks(title, agreed_hours, deadline, status, current_owner)",
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(30);
  return data && { rows: data as unknown as Notice[], now: Date.now() };
}

// A warning in plain words, for the bell and the emails. Names the task, never a
// person. The last safe start is never shown as a time, only the hours it takes.
export function describeNotice(kind: NoticeKind, task: NoticeTask, now: number) {
  const due = formatManila(task.deadline);
  const unfinished = ["open", "assigned", "changes_requested"].includes(task.status);
  if (unfinished && now >= Date.parse(task.deadline)) {
    return { title: `${task.title} is late.`, detail: `It was due ${due}.`, late: true };
  }
  const open = task.status === "open";
  const title = {
    nudge: `It's a good time to start ${task.title}.`,
    group_alert: open ? `Nobody has picked ${task.title} yet.` : `${task.title} isn't finished yet.`,
    at_risk: `${task.title} is at risk of being late.${open ? " Nobody has picked it yet." : ""}`,
  }[kind];
  return { title, detail: `It takes about ${describeHours(task.agreed_hours)} and is due ${due}.`, late: false };
}

// Why a warning no longer matters, or null if it still does.
export function whyOutdated(kind: NoticeKind, task: NoticeTask, userId: string, now: number): string | null {
  if (task.status === "submitted") return "Submitted since then";
  if (task.status === "approved") return "Approved since then";
  if (task.status === "removed") return "Removed since then";
  if (kind === "nudge" && task.current_owner !== userId) return "Not your task anymore";
  // A later deadline or fewer hours. A warning never comes earlier than this many
  // hours before the last safe start.
  const hours = { nudge: 48, group_alert: 24, at_risk: 0 }[kind];
  if (now < lastSafeStart(task.deadline, task.agreed_hours).getTime() - hours * 60 * 60 * 1000) {
    return kind === "at_risk" ? "Not at risk anymore" : "There's more time now";
  }
  return null;
}

// Newest first, split by day.
export function groupNotices(rows: Notice[], now: number) {
  const days: { day: string; items: { row: Notice; time: string }[] }[] = [];
  for (const row of rows) {
    const day = formatManilaDay(row.created_at, now);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    const time = day === "today" ? timeAgo(row.created_at, now) : formatManilaTime(row.created_at);
    days.at(-1)!.items.push({ row, time });
  }
  return days;
}
