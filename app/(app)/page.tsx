import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { describeActivity, type Activity } from "@/lib/activity";
import { personTint, projectTints, type Tint } from "@/lib/colors";
import { buildDashboard } from "@/lib/dashboard";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManilaShort, greeting, timeAgo } from "@/lib/time";
import { CardSkeleton } from "@/components/card-skeleton";
import { Clock, Countdown } from "@/components/clock";
import DotGrid from "@/components/dot-grid";
import {
  ActivityIcon,
  CalendarIcon,
  ProjectIcon,
  TasksIcon,
  WaitingIcon,
} from "@/components/icons";
import {
  buttonPrimary,
  cardWide,
  errorText,
  heading,
  hint,
  panel,
  panelShape,
  sectionHeading,
} from "@/components/ui";

export const metadata = { title: "Today · Duety" };

export default function TodayPage() {
  return (
    <>
      {/* Beside the sidebar and behind the cards. It stays put while the page scrolls. */}
      <div className="fixed inset-0 -z-10 bg-canvas md:left-60" aria-hidden="true">
        <DotGrid
          baseColor="#dce4d8"
          activeColor="#54734f"
          dotSize={4}
          gap={22}
          bounce={0.7}
          tension={0.3}
          stretch={0.4}
          glow={0.2}
        />
      </div>
      <Suspense fallback={<CardSkeleton />}>
        <Today />
      </Suspense>
    </>
  );
}

async function Today() {
  const profile = await requireConfirmedProfile("/");
  const supabase = await createClient();
  // The database returns only projects this person is an active member of.
  const [{ data: projectRows }, { data: tasks }, { data: confirmations }, { data: activityRows }] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name, created_at, plan_confirmed_at")
        .order("final_deadline"),
      supabase
        .from("tasks")
        .select("id, project_id, title, current_owner, agreed_hours, created_at, deadline, status")
        .neq("status", "removed"),
      supabase.from("plan_confirmations").select("project_id, user_id"),
      supabase
        .from("activity_log")
        .select("id, action, occurred_at, actor_id, details, projects(name), profiles(name), tasks(title)")
        .order("occurred_at", { ascending: false })
        .limit(6),
    ]);

  if (!projectRows || !tasks || !confirmations || !activityRows) {
    return (
      <div className={cardWide}>
        <h1 className={heading}>Today</h1>
        <p role="alert" className={`${errorText} mt-2`}>
          We couldn&apos;t load your projects. Please reload the page.
        </p>
      </div>
    );
  }

  const { now, next, upNext, projects, week, taskCount, dueThisWeek } = buildDashboard(
    profile.id,
    projectRows,
    tasks,
    confirmations,
  );
  const tints = projectTints(projectRows);
  const toConfirm = projects.filter((project) => project.needsMyConfirmation);
  const withOpenTasks = projects.filter((project) => project.openCount > 0);
  const activity = activityRows as unknown as Activity[];

  return (
    <div className="mx-auto max-w-5xl">
      <p className={hint}>
        <Clock start={now} />
      </p>
      <h1 className={`${heading} break-words`}>
        {greeting(now)}, {profile.name.split(" ")[0]}
      </h1>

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
          <ul className="mt-5 grid grid-cols-3 gap-2 sm:gap-4">
            <Stat icon={<ProjectIcon />} count={projects.length} text={projects.length === 1 ? "project" : "projects"} />
            <Stat icon={<TasksIcon />} count={taskCount} text={taskCount === 1 ? "task to do" : "tasks to do"} />
            <Stat icon={<CalendarIcon />} count={dueThisWeek} text="due in 7 days" />
          </ul>

          {/* Two columns on wide screens. On phones they become one list, in the order-* order. */}
          <div className="mt-4 flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
            <div className="contents lg:grid lg:gap-4">
              <section className={`${panel} order-1`} aria-label="Your next 7 days">
                <ul className="-m-3 grid grid-cols-7">
                  {week.map((day, i) => (
                    <li
                      key={day.date}
                      className={`rounded-2xl py-2 text-center ${i === 0 ? "bg-sage text-white" : ""}`}
                    >
                      <p className={`text-xs ${i === 0 ? "" : "text-muted"}`}>{weekday.format(new Date(day.date))}</p>
                      <p className="font-semibold">{Number(day.date.slice(8))}</p>
                      <p className="flex h-2 items-center justify-center gap-1">
                        {day.tasks.slice(0, 3).map((task) => (
                          <span
                            key={task.id}
                            className={`size-2 rounded-full ${i === 0 ? "bg-white" : tints.get(task.project_id)?.dot}`}
                          />
                        ))}
                        {day.tasks.length > 0 && <span className="sr-only">{day.tasks.length} due</span>}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              {next ? (
                <Countdown start={now} task={next} projectColor={tints.get(next.project_id)?.text} />
              ) : (
                <section className={`${panelShape} order-2 border-sage/20 bg-sage-pale`} aria-label="Next deadline">
                  <h2 className={sectionHeading}>No deadlines coming up</h2>
                  <p className={`${hint} mt-1`}>Your next task will show here.</p>
                </section>
              )}

              {upNext.length > 0 && (
                <Panel title="Up next" icon={<TasksIcon />} order="order-4">
                  {upNext.map((task) => (
                    <Row
                      key={task.id}
                      href={`/projects/${task.project_id}`}
                      title={task.title}
                      note={task.project}
                      tint={tints.get(task.project_id)}
                    >
                      <span className={task.overdue ? "text-danger" : ""}>
                        {task.overdue && "Was due "}
                        {formatManilaShort(task.deadline, now)}
                      </span>
                    </Row>
                  ))}
                </Panel>
              )}
            </div>

            <div className="contents lg:grid lg:gap-4">
              <Panel title="Waiting for you" icon={<WaitingIcon />} order="order-3" empty="Nothing is waiting for you.">
                {[
                  ...toConfirm.map((project) => (
                    <li key={`confirm-${project.id}`} className="py-3 text-sm">
                      <p className="font-semibold">Confirm the plan</p>
                      <p className={`mb-3 break-words ${tints.get(project.id)?.text}`}>{project.name}</p>
                      <Link href={`/projects/${project.id}`} className={buttonPrimary}>
                        Review plan
                      </Link>
                    </li>
                  )),
                  ...withOpenTasks.map((project) => (
                    <Row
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
                empty="What your group does will show here."
              >
                {activity.map((row) => {
                  const text = describeActivity(row, profile.id);
                  return (
                    text && (
                      <li key={row.id} className="flex gap-3 py-3 text-sm">
                        <span
                          aria-hidden="true"
                          className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${
                            !row.actor_id || row.actor_id === profile.id
                              ? "bg-sage-pale text-sage"
                              : personTint(row.actor_id).tile
                          }`}
                        >
                          {row.profiles ? row.profiles.name.slice(0, 1).toUpperCase() : <ActivityIcon />}
                        </span>
                        <div className="min-w-0">
                          <p className="break-words">{text}</p>
                          <p className="break-words text-muted">
                            {row.projects?.name}, {timeAgo(row.occurred_at, now)}
                          </p>
                        </div>
                      </li>
                    )
                  );
                })}
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" });

function Stat({ icon, count, text }: { icon: ReactNode; count: number; text: string }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-card p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
      <Tile>{icon}</Tile>
      <p className="min-w-0 text-sm text-muted">
        <span className="block font-serif text-3xl leading-none font-semibold text-ink lining-nums">{count}</span> {text}
      </p>
    </li>
  );
}

function Tile({ children, color = "bg-sage-pale" }: { children: ReactNode; color?: string }) {
  return <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${color}`}>{children}</span>;
}

type PanelProps = {
  title: string;
  icon: ReactNode;
  order: string;
  empty?: string;
  children: ReactNode[];
};

function Panel({ title, icon, order, empty, children }: PanelProps) {
  return (
    <section className={`${panel} ${order}`} aria-label={title}>
      <div className="flex items-center gap-3">
        <Tile>{icon}</Tile>
        <h2 className={sectionHeading}>{title}</h2>
      </div>
      {children.length === 0 ? (
        <p className={`${hint} mt-3`}>{empty}</p>
      ) : (
        <ul className="mt-2 -mb-3 divide-y divide-line">{children}</ul>
      )}
    </section>
  );
}

type RowProps = { href: string; title: string; note: string; tint?: Tint; children?: ReactNode };

function Row({ href, title, note, tint, children }: RowProps) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-3 text-sm hover:underline">
        <Tile color={tint?.tile}>
          <ProjectIcon className={tint?.text} />
        </Tile>
        <span className="flex min-w-0 flex-1 flex-col xl:flex-row xl:items-center xl:justify-between xl:gap-4">
          <span className="min-w-0">
            <span className="block font-semibold break-words">{title}</span>
            <span className="block break-words text-muted">{note}</span>
          </span>
          {children && <span className="shrink-0 text-muted">{children}</span>}
        </span>
      </Link>
    </li>
  );
}
