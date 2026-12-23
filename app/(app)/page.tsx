import { Suspense } from "react";
import Link from "next/link";
import { buildDashboard } from "@/lib/dashboard";
import { lastSafeStartPassed } from "@/lib/estimate";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManila } from "@/lib/time";
import { CardSkeleton } from "@/components/card-skeleton";
import { cardWide, errorText, heading, hint, sectionHeading } from "@/components/ui";

export const metadata = { title: "Dashboard · Duety" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

const list = "mt-2 divide-y divide-line border-y border-line";
const row = "flex flex-col gap-1 py-3 text-sm hover:underline sm:flex-row sm:justify-between sm:gap-4";

async function Dashboard() {
  const profile = await requireConfirmedProfile("/");
  const supabase = await createClient();
  // The database returns only projects this person is an active member of.
  const [{ data: projectRows }, { data: tasks }, { data: confirmations }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, final_deadline, plan_confirmed_at")
      .order("final_deadline"),
    supabase
      .from("tasks")
      .select("id, project_id, title, current_owner, agreed_hours, deadline, status")
      .neq("status", "removed"),
    supabase.from("plan_confirmations").select("project_id, user_id"),
  ]);

  if (!projectRows || !tasks || !confirmations) {
    return (
      <div className={cardWide}>
        <h1 className={heading}>Dashboard</h1>
        <p role="alert" className={`${errorText} mt-2`}>
          We couldn&apos;t load your dashboard. Please reload the page.
        </p>
      </div>
    );
  }

  const { myTasks, projects } = buildDashboard(profile.id, projectRows, tasks, confirmations);
  const toConfirm = projects.filter((project) => project.needsMyConfirmation);
  const withOpenTasks = projects.filter((project) => project.openCount > 0);

  return (
    <div className={cardWide}>
      <h1 className={heading}>Dashboard</h1>
      <p className={`${hint} mt-1 break-words`}>
        Signed in as {profile.name} ({profile.email})
      </p>

      <section className="mt-8" aria-labelledby="my-tasks">
        <h2 id="my-tasks" className={sectionHeading}>
          My tasks
        </h2>
        {myTasks.length === 0 ? (
          <p className={`${hint} mt-2`}>You have no unfinished tasks.</p>
        ) : (
          <ul className={list}>
            {myTasks.map((task) => (
              <li key={task.id}>
                <Link href={`/projects/${task.project_id}`} className={row}>
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{task.title}</span>
                    <span className="block break-words text-muted">{task.project}</span>
                  </span>
                  <span className="shrink-0 sm:text-right">
                    <span
                      className={`block ${
                        lastSafeStartPassed(task.deadline, task.agreed_hours) ? "text-danger" : ""
                      }`}
                    >
                      Start by {formatManila(task.startBy)}
                    </span>
                    <span className="block text-muted">Due {formatManila(task.deadline)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(toConfirm.length > 0 || withOpenTasks.length > 0) && (
        <section className="mt-8" aria-labelledby="attention">
          <h2 id="attention" className={sectionHeading}>
            Needs your attention
          </h2>
          <ul className={list}>
            {toConfirm.map((project) => (
              <li key={`confirm-${project.id}`}>
                <Link href={`/projects/${project.id}`} className={row}>
                  <span>Confirm the plan</span>
                  <span className="min-w-0 sm:text-right break-words text-muted">{project.name}</span>
                </Link>
              </li>
            ))}
            {withOpenTasks.map((project) => (
              <li key={`open-${project.id}`}>
                <Link href={`/projects/${project.id}`} className={row}>
                  <span>
                    {project.openCount} open {project.openCount === 1 ? "task" : "tasks"} to pick
                  </span>
                  <span className="min-w-0 sm:text-right break-words text-muted">{project.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8" aria-labelledby="projects">
        <h2 id="projects" className={sectionHeading}>
          Projects
        </h2>
        {projects.length === 0 ? (
          <p className={`${hint} mt-2`}>
            No projects yet. Create one, or open an invite link from your leader.
          </p>
        ) : (
          <ul className={list}>
            {projects.map((project) => (
              <li key={project.id}>
                <Link href={`/projects/${project.id}`} className={row}>
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{project.name}</span>
                    <span className="block text-muted">Due {formatManila(project.final_deadline)}</span>
                  </span>
                  <span className="shrink-0 sm:text-right text-muted">
                    <span className="block">
                      {project.taskCount} {project.taskCount === 1 ? "task" : "tasks"}
                    </span>
                    {project.taskCount > 0 && (
                      <span className="block">
                        {project.plan_confirmed_at ? "Plan confirmed" : "Plan not confirmed"}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link href="/projects/new" className={`${hint} mt-3 inline-block py-2 hover:underline`}>
          + New project
        </Link>
      </section>
    </div>
  );
}
