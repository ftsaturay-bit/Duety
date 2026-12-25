import { createClient } from "@/lib/supabase/server";
import { errorText } from "@/components/ui";
import { Plan } from "./plan";
import { ProjectShell, type ProjectData } from "./project-shell";
import { Tasks, type Task } from "./tasks";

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
  const [{ data: taskRows }, { data: confirmations }] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, current_owner, size, difficulty, agreed_hours, deadline, status")
      .eq("project_id", id)
      .neq("status", "removed")
      .order("deadline"),
    supabase.from("plan_confirmations").select("user_id").eq("project_id", id),
  ]);
  if (!taskRows || !confirmations) {
    return (
      <p role="alert" className={`${errorText} mt-6`}>
        We couldn&apos;t load the tasks. Please reload the page.
      </p>
    );
  }

  const tasks = taskRows as Task[];
  const active = members.filter((m) => m.accepted_at && !m.left_at);
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.profiles?.name ?? "Member"]));

  return (
    <>
      {tasks.length > 0 && (
        <Plan
          projectId={id}
          confirmedAt={project.plan_confirmed_at}
          confirmed={confirmations.length}
          needed={Math.floor(active.length / 2) + 1}
          mine={confirmations.some((c) => c.user_id === userId)}
        />
      )}
      <Tasks
        projectId={id}
        tasks={tasks}
        people={active.map((m) => ({ id: m.user_id, name: names[m.user_id] }))}
        names={names}
        isLeader={isLeader}
        confirmations={confirmations.length}
      />
    </>
  );
}
