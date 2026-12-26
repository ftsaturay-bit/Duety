import { lastSafeStart } from "./estimate";
import { utcToManila } from "./time";

type Project = { id: string; name: string; plan_confirmed_at: string | null };
type Task = {
  id: string;
  project_id: string;
  title: string;
  current_owner: string | null;
  agreed_hours: number;
  created_at: string;
  deadline: string;
  status: string;
};
type Confirmation = { project_id: string; user_id: string };

// Sorts one person's projects and tasks into what the Today screen shows.
// `tasks` must not include removed ones.
export function buildDashboard(
  userId: string,
  projects: Project[],
  tasks: Task[],
  confirmations: Confirmation[],
  now = Date.now(),
) {
  const names = new Map(projects.map((project) => [project.id, project.name]));

  const myTasks = tasks
    .filter(
      (task) =>
        task.current_owner === userId && ["assigned", "changes_requested"].includes(task.status),
    )
    .map((task) => ({
      ...task,
      project: names.get(task.project_id) ?? "",
      startBy: lastSafeStart(task.deadline, task.agreed_hours).toISOString(),
      overdue: Date.parse(task.deadline) <= now,
    }))
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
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
        !confirmations.some((c) => c.project_id === project.id && c.user_id === userId),
    };
  });

  // Today and the six days after it, in Philippine time, with my tasks due each day.
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = utcToManila(new Date(now + i * 24 * 60 * 60 * 1000).toISOString()).slice(0, 10);
    return { date, tasks: myTasks.filter((task) => utcToManila(task.deadline).startsWith(date)) };
  });

  return {
    now,
    next,
    upNext: myTasks.filter((task) => task !== next),
    projects: summaries,
    week,
    taskCount: myTasks.length,
    dueThisWeek: week.reduce((total, day) => total + day.tasks.length, 0),
  };
}
