import { addDays } from "./calendar";
import { urgency } from "./estimate";
import { describeChange, type PlanChange } from "./plan-changes";
import { utcToManila } from "./time";

type Project = { id: string; name: string; plan_confirmed_at: string | null };
type Task = {
  id: string;
  project_id: string;
  title: string;
  current_owner: string | null;
  agreed_hours: number;
  deadline: string;
  status: string;
};
export type Member = {
  project_id: string;
  user_id: string;
  role: string;
  profiles: { name: string } | null;
};

// The tasks this person still has to do in every project, soonest deadline first.
function myUnfinishedTasks(
  userId: string,
  projects: { id: string; name: string }[],
  tasks: Task[],
  now: number,
) {
  const names = new Map(projects.map((project) => [project.id, project.name]));
  return tasks
    .filter(
      (task) =>
        task.current_owner === userId && ["assigned", "changes_requested"].includes(task.status),
    )
    .map((task) => ({
      ...task,
      project: names.get(task.project_id) ?? "",
      overdue: Date.parse(task.deadline) <= now,
      urgency: urgency(task.deadline, task.agreed_hours, now),
    }))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
}

// The groups on My tasks. "Soon" is today and the six days after it in
// Philippine time, the same seven days as on Today.
export function groupMyTasks(
  userId: string,
  projects: { id: string; name: string }[],
  allTasks: Task[],
  now = Date.now(),
) {
  const tasks = myUnfinishedTasks(userId, projects, allTasks, now);
  const end = addDays(manilaDate(now), 7);
  const isSoon = (task: Task) => utcToManila(task.deadline).slice(0, 10) < end;
  const ahead = tasks.filter((task) => !task.overdue);
  return {
    now,
    late: tasks.filter((task) => task.overdue),
    soon: ahead.filter(isSoon),
    later: ahead.filter((task) => !isSoon(task)),
  };
}

const manilaDate = (time: number) => utcToManila(new Date(time).toISOString()).slice(0, 10);

// Sorts one person's projects and tasks into what the Today screen shows.
// `tasks` must not include removed ones. `changes` needs this person's own rows
// and the refused ones.
export function buildDashboard(
  userId: string,
  projects: Project[],
  tasks: Task[],
  members: Member[],
  changes: PlanChange[],
  now = Date.now(),
) {
  const names = new Map(projects.map((project) => [project.id, project.name]));
  const myTasks = myUnfinishedTasks(userId, projects, tasks, now);
  // The countdown shows the next deadline still ahead. Overdue tasks stay at the
  // top of the list below it.
  const next = myTasks.find((task) => !task.overdue);

  const summaries = projects.map((project) => {
    const own = tasks.filter((task) => task.project_id === project.id);
    return {
      ...project,
      openCount: own.filter((task) => task.status === "open").length,
      needsMyConfirmation:
        own.length > 0 &&
        !project.plan_confirmed_at &&
        changes.some((c) => c.project_id === project.id && c.user_id === userId && !c.refused),
    };
  });

  // What others said no to in the projects this person leads. Submitted and
  // approved tasks can't be changed any more, so there's nothing to sort out.
  const people = Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.name ?? "Member"]));
  const led = new Set(
    members.filter((m) => m.user_id === userId && m.role === "leader").map((m) => m.project_id),
  );
  const locked = new Set(
    tasks.filter((task) => ["submitted", "approved"].includes(task.status)).map((task) => task.id),
  );
  const refusals = changes
    .filter((c) => c.refused && c.user_id !== userId && led.has(c.project_id) && !locked.has(c.task_id))
    .map((c) => ({
      project_id: c.project_id,
      project: names.get(c.project_id) ?? "",
      task_id: c.task_id,
      user_id: c.user_id,
      who: people[c.user_id] ?? "Member",
      field: c.field,
      ...describeChange(c, people, now),
    }));

  // Today and the six days after it, in Philippine time, with my tasks due each day.
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(manilaDate(now), i);
    return { date, tasks: myTasks.filter((task) => utcToManila(task.deadline).startsWith(date)) };
  });

  return {
    now,
    next,
    upNext: myTasks.filter((task) => task !== next),
    projects: summaries,
    refusals,
    week,
    taskCount: myTasks.length,
    dueThisWeek: week.reduce((total, day) => total + day.tasks.length, 0),
  };
}
