import { createClient } from "@/lib/supabase/server";
import { countAgreedBefore, type PlanChange } from "@/lib/plan-changes";
import { errorText } from "@/components/ui";
import { Plan } from "./plan";
import { ProjectShell, type ProjectData } from "./project-shell";
import { canChange, Tasks, type Task } from "./tasks";

export const metadata = { title: "Tasks · Duety" };

export default function TasksPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <ProjectShell params={params} tab="">
      {(data) => <TasksTab {...data} />}
    </ProjectShell>
  );
}

async function TasksTab({ id, userId, isLeader, members, project }: ProjectData) {
  const supabase = await createClient();
  // Before the tasks, so an answer is never about something newer than the page shows.
  const { data: changeRows } = await supabase
    .from("plan_changes")
    .select("project_id, user_id, task_id, title, field, old_value, new_value, refused, first_time")
    .eq("project_id", id)
    .order("title")
    .order("field");
  const [{ data: taskRows }, { data: confirmations }] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, current_owner, size, difficulty, agreed_hours, deadline, status")
      .eq("project_id", id)
      .neq("status", "removed")
      .order("deadline"),
    supabase.from("plan_confirmations").select("user_id").eq("project_id", id),
  ]);
  if (!changeRows || !taskRows || !confirmations) {
    return (
      <p role="alert" className={`${errorText} mt-6`}>
        We couldn&apos;t load the tasks. Please reload the page.
      </p>
    );
  }

  const changes = changeRows as PlanChange[];
  const tasks = taskRows as Task[];
  const active = members.filter((m) => m.accepted_at && !m.left_at);
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.name ?? "Member"]));

  const people = active.map((m) => ({ id: m.user_id, name: names[m.user_id] }));

  return (
    <Tasks
      projectId={id}
      userId={userId}
      tasks={tasks}
      people={people}
      names={names}
      isLeader={isLeader}
      othersAgreed={countAgreedBefore(changes, confirmations.map((c) => c.user_id), userId)}
    >
      {(tasks.length > 0 || changes.length > 0) && (
        <Plan
          projectId={id}
          userId={userId}
          isLeader={isLeader}
          confirmedAt={project.plan_confirmed_at}
          people={people}
          names={names}
          confirmed={confirmations.map((c) => c.user_id)}
          needed={Math.floor(active.length / 2) + 1}
          changes={changes}
          editable={tasks.filter((task) => canChange(task.status)).map((task) => task.id)}
        />
      )}
    </Tasks>
  );
}
