import { urgency } from "./estimate";

type Groupable = { current_owner: string | null; agreed_hours: number; deadline: string; status: string };

// Splits a project's tasks into the three groups on the Tasks page, keeping
// their order, and marks the unfinished ones that are short on time.
export function groupTasks<T extends Groupable>(userId: string, tasks: T[], now = Date.now()) {
  const marked = tasks.map((task) => {
    const unfinished = task.status !== "submitted" && task.status !== "approved";
    return {
      ...task,
      overdue: unfinished && Date.parse(task.deadline) <= now,
      urgency: unfinished ? urgency(task.deadline, task.agreed_hours, now) : ("calm" as const),
    };
  });
  return {
    now,
    mine: marked.filter((task) => task.current_owner === userId),
    open: marked.filter((task) => !task.current_owner),
    others: marked.filter((task) => task.current_owner && task.current_owner !== userId),
  };
}
