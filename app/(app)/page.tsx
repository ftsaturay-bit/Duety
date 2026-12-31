import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { groupActivity, type Activity } from "@/lib/activity";
import { projectTints } from "@/lib/colors";
import { accomplished, buildDashboard, tasksToApprove, type Member, type Review } from "@/lib/dashboard";
import { changeText, type PlanChange } from "@/lib/plan-changes";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { greeting, hoursLeft } from "@/lib/time";
import { ActivityDay } from "@/components/activity-day";
import { Avatar } from "@/components/avatar";
import { CardSkeleton } from "@/components/card-skeleton";
import { Clock, Countdown } from "@/components/clock";
import {
  ActivityIcon,
  CalendarIcon,
  ProjectIcon,
  TasksIcon,
  WaitingIcon,
} from "@/components/icons";
import { DueNote, ProjectRow } from "@/components/project-row";
import { Tile } from "@/components/tile";
import {
  buttonPrimary,
  buttonText,
  cardWide,
  errorText,
  heading,
  hint,
  panel,
  panelShape,
  scrollList,
  sectionHeading,
} from "@/components/ui";
import { Week } from "./week";

export const metadata = { title: "Today · Duety" };

export default function TodayPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <Today />
    </Suspense>
  );
}

async function Today() {
  const profile = await requireConfirmedProfile("/");
  const supabase = await createClient();
  // Nothing approves work on its own when its 24 hours end, so do it before loading.
  await supabase.rpc("check_waiting_work");
  // The database returns only projects this person is an active member of.
  const [
    { data: projectRows },
    { data: tasks },
    { data: members },
    { data: changes },
    { data: activityRows },
    { data: reviews },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, created_at, plan_confirmed_at")
      .order("final_deadline"),
    supabase
      .from("tasks")
      .select("id, project_id, title, current_owner, agreed_hours, deadline, status")
      .neq("status", "removed"),
    supabase.from("members").select("project_id, user_id, role, profiles(name)"),
    supabase
      .from("plan_changes")
      .select("project_id, user_id, task_id, title, field, old_value, new_value, refused, first_time")
      .or(`user_id.eq.${profile.id},refused.is.true`),
    supabase
      .from("activity_log")
      .select("id, action, occurred_at, actor_id, details, projects(name), profiles(name), tasks(title)")
      .order("occurred_at", { ascending: false })
      .order("seq", { ascending: false })
      .limit(30),
    supabase.rpc("my_reviews"),
  ]);

  if (!projectRows || !tasks || !members || !changes || !activityRows || !reviews) {
    return (
      <div className={cardWide}>
        <h1 className={heading}>Today</h1>
        <p role="alert" className={`${errorText} mt-2`}>
          We couldn&apos;t load your projects. Please reload the page.
        </p>
      </div>
    );
  }

  const { now, next, upNext, projects, refusals, week, taskCount, dueThisWeek } = buildDashboard(
    profile.id,
    projectRows,
    tasks,
    members as unknown as Member[],
    changes as PlanChange[],
  );
  const tints = projectTints(projectRows);
  const toConfirm = projects.filter((project) => project.needsMyConfirmation);
  const withOpenTasks = projects.filter((project) => project.openCount > 0);
  const toApprove = tasksToApprove(projectRows, tasks, reviews as Review[]);
  const names = new Map((members as unknown as Member[]).map((m) => [m.user_id, m.profiles?.name ?? "Member"]));
  const progress = accomplished(profile.id, tasks);
  const activity = groupActivity(activityRows as unknown as Activity[], profile.id, now);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className={hint}>
            <Clock start={now} />
          </p>
          <h1 className={`${heading} break-words`}>
            {greeting(now)}, {profile.name.split(" ")[0]}
          </h1>
        </div>
        {progress && (
          <div className="shrink-0 text-sm sm:w-56">
            <p>
              <span className="font-semibold">
                {progress.done} of {progress.total}
              </span>{" "}
              <span className="text-muted">{progress.total === 1 ? "task" : "tasks"} accomplished</span>
            </p>
            {/* One piece per task. */}
            <div aria-hidden="true" className="mt-2 flex h-1.5 gap-1">
              {Array.from({ length: progress.total }, (_, i) => (
                <span key={i} className={`flex-1 rounded-full ${i < progress.done ? "bg-main" : "bg-line"}`} />
              ))}
            </div>
          </div>
        )}
      </div>

      {projects.length === 0 ? (
        <section className={`${panel} mt-6 max-w-md`}>
          <h2 className={sectionHeading}>No projects yet</h2>
          <p className={`${hint} mt-1 mb-4`}>Create one, or open an invite link from your leader.</p>
          <Link href="/projects/new" className={buttonPrimary}>
            New project
          </Link>
        </section>
      ) : (
        <>
          {/* Two columns on wide screens. On phones they become one list, in the order-* order. */}
          <div className="mt-5 flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
            <div className="contents lg:grid lg:gap-4">
              <ul className="grid grid-cols-3 gap-2 sm:gap-4">
                <Stat icon={<ProjectIcon />} count={projects.length} text={projects.length === 1 ? "project" : "projects"} />
                <Stat icon={<TasksIcon />} count={taskCount} text={taskCount === 1 ? "task to do" : "tasks to do"} />
                <Stat icon={<CalendarIcon />} count={dueThisWeek} text="due in 7 days" />
              </ul>

              <Week
                now={now}
                days={week.map(({ date, tasks }) => ({
                  date,
                  tasks: tasks.map((task) => ({ ...task, tint: tints.get(task.project_id) })),
                }))}
              />

              {next ? (
                <Countdown start={now} task={next} projectColor={tints.get(next.project_id)?.text} />
              ) : (
                <section className={`${panelShape} order-2 border-line bg-side`} aria-label="Next deadline">
                  <h2 className={sectionHeading}>No deadlines coming up</h2>
                  <p className={`${hint} mt-1`}>Your next task will show here.</p>
                </section>
              )}

              {upNext.length > 0 && (
                <Panel title="Up next" icon={<TasksIcon />} order="order-4" seeAll="/my-tasks">
                  {upNext.slice(0, 3).map((task) => (
                    <ProjectRow
                      key={task.id}
                      href={`/projects/${task.project_id}`}
                      title={task.title}
                      note={task.project}
                      tint={tints.get(task.project_id)}
                    >
                      <DueNote {...task} now={now} />
                    </ProjectRow>
                  ))}
                </Panel>
              )}
            </div>

            <div className="contents lg:grid lg:gap-4">
              <Panel title="Waiting for you" icon={<WaitingIcon />} order="order-3" height="max-h-64" empty="Nothing is waiting for you.">
                {[
                  ...toApprove.map((task) => {
                    const who = task.current_owner && names.get(task.current_owner);
                    const when = `pproved automatically ${hoursLeft(task.submitted_at, now)}`;
                    return (
                      <li key={`approve-${task.id}`}>
                        <Link
                          href={`/projects/${task.project_id}`}
                          className="flex items-center gap-3 py-3 text-sm hover:underline"
                        >
                          <Avatar id={task.current_owner ?? ""} name={who || "?"} isMe={false} />
                          <span className="min-w-0 break-words">
                            <span className="block font-semibold">Approve {task.title}</span>
                            <span className="block">{who ? `From ${who}, a${when}` : `A${when}`}</span>
                            <span className={`block ${tints.get(task.project_id)?.text}`}>{task.project}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  }),
                  ...toConfirm.map((project) => (
                    <li key={`confirm-${project.id}`} className="py-3 text-sm">
                      <p className="font-semibold">Agree on the tasks</p>
                      <p className={`mb-3 break-words ${tints.get(project.id)?.text}`}>{project.name}</p>
                      <Link href={`/projects/${project.id}`} className={buttonPrimary}>
                        Review tasks
                      </Link>
                    </li>
                  )),
                  ...refusals.map((refusal) => (
                    <li key={`no-${refusal.user_id}-${refusal.task_id}-${refusal.field}`}>
                      <Link
                        href={`/projects/${refusal.project_id}`}
                        className="flex items-center gap-3 py-3 text-sm hover:underline"
                      >
                        <Avatar id={refusal.user_id} name={refusal.who} isMe={false} />
                        <span className="min-w-0 break-words">
                          <span className="block font-semibold">{refusal.who} disagreed</span>
                          <span className="block">
                            {refusal.title}: {changeText(refusal.field, refusal)}
                          </span>
                          <span className={`block ${tints.get(refusal.project_id)?.text}`}>{refusal.project}</span>
                        </span>
                      </Link>
                    </li>
                  )),
                  ...withOpenTasks.map((project) => (
                    <ProjectRow
                      key={`open-${project.id}`}
                      href={`/projects/${project.id}`}
                      title={`${project.openCount} open ${project.openCount === 1 ? "task" : "tasks"} to pick`}
                      note={project.name}
                      tint={tints.get(project.id)}
                    />
                  )),
                ]}
              </Panel>

              <Panel
                title="Recent activity"
                icon={<ActivityIcon />}
                order="order-5"
                height="max-h-80"
                empty="What your group does will show here."
              >
                {activity.map(({ day, items }) => (
                  <ActivityDay key={day} day={day} items={items} userId={profile.id} />
                ))}
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ icon, count, text }: { icon: ReactNode; count: number; text: string }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4 lg:flex-col lg:items-start xl:flex-row xl:items-center">
      <Tile>{icon}</Tile>
      <p className="min-w-0 text-sm text-muted">
        <span className="block font-serif text-2xl leading-none font-semibold text-ink lining-nums">{count}</span> {text}
      </p>
    </li>
  );
}

type PanelProps = {
  title: string;
  icon: ReactNode;
  order: string;
  height?: string; // a max height: longer lists scroll inside the panel
  empty?: string;
  seeAll?: string; // the page with the whole list
  children: ReactNode[];
};

function Panel({ title, icon, order, height, empty, seeAll, children }: PanelProps) {
  return (
    <section className={`${panel} ${order}`} aria-label={title}>
      <div className="flex items-center gap-3">
        <Tile>{icon}</Tile>
        <h2 className={sectionHeading}>{title}</h2>
        {seeAll && (
          <Link href={seeAll} className={`${buttonText} ml-auto`}>
            See all
          </Link>
        )}
      </div>
      {children.length === 0 ? (
        <p className={`${hint} mt-3`}>{empty}</p>
      ) : (
        <ul
          className={`mt-2 -mb-3 ${height ? `${scrollList} scroll-fade ${height}` : "divide-y divide-line"}`}
          aria-label={title}
          tabIndex={height ? 0 : undefined} // so the keyboard can scroll it
        >
          {children}
        </ul>
      )}
    </section>
  );
}
