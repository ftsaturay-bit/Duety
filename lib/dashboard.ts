import { lastSafeStart } from "./estimate";

type Project = { id: string; name: string; final_deadline: string; plan_confirmed_at: string | null };
type Task = {
  id: string;
  project_id: string;
  title: string;
  current_owner: string | null;
  agreed_hours: number;
  deadline: string;
  status: string;
};
type Confirmation = { project_id: string; user_id: string };

// Sorts one person's projects and tasks into what the dashboard shows.
// `tasks` must not include removed ones.
export function buildDashboard(
  userId: string,
  projects: Project[],
  tasks: Task[],
  confirmations: Confirmation[],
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
      startBy: lastSafeStart(task.deadline, task.agreed_hours),
    }))
    .sort((a, b) => a.startBy.getTime() - b.startBy.getTime());

  const summaries = projects.map((project) => {
    const own = tasks.filter((task) => task.project_id === project.id);
    return {
      ...project,
      taskCount: own.length,
      openCount: own.filter((task) => task.status === "open").length,
      needsMyConfirmation:
        own.length > 0 &&
        !project.plan_confirmed_at &&
        !confirmations.some((c) => c.project_id === project.id && c.user_id === userId),
    };
  });

  return { myTasks, projects: summaries };
}
