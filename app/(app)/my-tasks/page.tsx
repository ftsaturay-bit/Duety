import { Suspense } from "react";
import { projectTints } from "@/lib/colors";
import { groupMyTasks } from "@/lib/dashboard";
import { describeHours } from "@/lib/estimate";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { CardSkeleton } from "@/components/card-skeleton";
import { DueNote, ProjectRow } from "@/components/project-row";
import { cardWide, errorText, heading, hint, panel, sectionHeading } from "@/components/ui";

export const metadata = { title: "My tasks · Duety" };

export default function MyTasksPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <MyTasks />
    </Suspense>
  );
}

async function MyTasks() {
  const profile = await requireConfirmedProfile("/my-tasks");
  const supabase = await createClient();
  const [{ data: projects }, { data: tasks }] = await Promise.all([
    supabase.from("projects").select("id, name, created_at"),
    supabase
      .from("tasks")
      .select("id, project_id, title, current_owner, agreed_hours, deadline, status")
      .eq("current_owner", profile.id),
  ]);

  if (!projects || !tasks) {
    return (
      <div className={cardWide}>
        <h1 className={heading}>My tasks</h1>
        <p role="alert" className={`${errorText} mt-2`}>
          We couldn&apos;t load your tasks. Please reload the page.
        </p>
      </div>
    );
  }

  const tints = projectTints(projects);
  const { now, late, soon, later } = groupMyTasks(profile.id, projects, tasks);
  const groups = [
    { title: "Late", tasks: late },
    { title: "Next 7 days", tasks: soon },
    { title: "Later", tasks: later },
  ].filter((group) => group.tasks.length > 0);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className={heading}>My tasks</h1>
      <div className="mt-5 grid gap-4">
        {groups.length === 0 && <p className={`${panel} ${hint}`}>You don&apos;t have a task yet.</p>}
        {groups.map((group) => (
          <section key={group.title} className={panel} aria-label={group.title}>
            <h2 className={sectionHeading}>{group.title}</h2>
            <ul className="mt-1 -mb-3 divide-y divide-line">
              {group.tasks.map((task) => (
                <ProjectRow
                  key={task.id}
                  href={`/projects/${task.project_id}`}
                  title={task.title}
                  note={`${task.project}, about ${describeHours(task.agreed_hours)}`}
                  tint={tints.get(task.project_id)}
                >
                  <DueNote {...task} now={now} />
                </ProjectRow>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
