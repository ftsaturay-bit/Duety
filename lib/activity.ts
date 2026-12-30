export type Activity = {
  id: string;
  action: string;
  occurred_at: string;
  actor_id: string | null;
  details: { to?: string | null };
  projects: { name: string } | null;
  profiles: { name: string } | null; // who did it
  tasks: { title: string } | null;
};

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
    default:
      return null;
  }
}
