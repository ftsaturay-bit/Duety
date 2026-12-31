import type { ReactNode } from "react";
import { assignTask, createTask, pickTask, removeTask, setTaskHours, updateTask } from "@/app/actions";
import type { Review } from "@/lib/dashboard";
import { describeHours, hoursRange, type Difficulty, type Size } from "@/lib/estimate";
import { opensInBrowser, proofName, type proofVersions } from "@/lib/proof";
import { groupTasks } from "@/lib/task-groups";
import { formatManilaShort, utcToManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { AddIcon, FileIcon, LinkIcon } from "@/components/icons";
import { NoticeArea } from "@/components/notice";
import { TimeNote } from "@/components/time-note";
import { buttonSmall, buttonText, errorText, hint, input, label, panel, sectionHeading } from "@/components/ui";
import { ReviewWork } from "./review-work";
import { SubmitWork } from "./submit-work";

export type Task = {
  id: string;
  title: string;
  current_owner: string | null;
  size: Size;
  difficulty: Difficulty;
  agreed_hours: number;
  deadline: string;
  status: "open" | "assigned" | "submitted" | "approved" | "changes_requested";
  versions: ReturnType<typeof proofVersions>; // submitted work, latest first
  review_mode: "leader" | "majority" | "count" | null; // the approval rule when it was submitted
  auto_approved: boolean;
  review?: Review; // what this person may know about the votes
};

export type Person = { id: string; name: string };

const sizes = { S: "Small", M: "Medium", L: "Large" };
const difficulties = { easy: "Easy", medium: "Medium", hard: "Hard" };
const statuses = {
  open: "Open",
  assigned: "Assigned",
  submitted: "Waiting for approval",
  approved: "Approved",
  changes_requested: "Changes requested",
};

export const canChange = (status: Task["status"]) => status !== "submitted" && status !== "approved";

const short = (hours: number) => Number(hours.toFixed(1));

// A <summary> that looks like a button and opens what's below it.
const summaryButton = `${buttonSmall} inline-flex w-fit list-none items-center gap-2 [&::-webkit-details-marker]:hidden`;

type Props = {
  projectId: string;
  userId: string;
  tasks: Task[]; // soonest deadline first
  people: Person[]; // active members, who can own a task
  names: Record<string, string>; // everyone's name by user id
  isLeader: boolean;
  othersAgreed: number; // how many other people agreed, and get asked about a change
  children: ReactNode; // the plan, beside the tasks on wide screens and above them on phones
};

export function Tasks({ tasks, children, ...rest }: Props) {
  const { projectId, userId, people, isLeader, othersAgreed } = rest;
  const { now, mine, open, others } = groupTasks(userId, tasks);
  const shared = { ...rest, now };

  return (
    <NoticeArea>
      <div className="mt-5 grid gap-4">
        {isLeader && (
          <details>
            <summary className={summaryButton}>
              <AddIcon />
              Add a task
            </summary>
            <div className={`${panel} mt-3`}>
              {othersAgreed > 0 && <AskAgain>{askAgain(othersAgreed)}</AskAgain>}
              <ActionForm
                resetKey={tasks.length} // starts empty again once a task is added
                done="Task added."
                action={createTask}
                button="Add task"
                pendingButton="Adding…"
                buttonClassName={buttonSmall}
                className="mt-3 space-y-4"
              >
                <input type="hidden" name="project_id" value={projectId} />
                <TaskFields />
                <label className="block">
                  <span className={label}>Owner</span>
                  <OwnerSelect people={people} />
                </label>
              </ActionForm>
            </div>
          </details>
        )}

        {tasks.length === 0 ? (
          <>
            <p className={`${panel} ${hint}`}>
              {isLeader ? "No tasks yet. Add the first one above." : "No tasks yet. Your leader adds them."}
            </p>
            {children}
          </>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
            <div className="min-w-0 lg:col-start-2">{children}</div>
            <div className="grid min-w-0 gap-4 lg:col-start-1 lg:row-start-1">
              <Group title="Your tasks" tasks={mine} empty="You don't have a task yet." {...shared} />
              <Group title="Open to pick" tasks={open} {...shared} />
              <Group title="Rest of the group" tasks={others} {...shared} />
            </div>
          </div>
        )}
      </div>
    </NoticeArea>
  );
}

type MarkedTask = ReturnType<typeof groupTasks<Task>>["mine"][number];
type RowProps = Omit<Props, "tasks" | "children"> & { now: number };

// A group with no tasks is hidden, unless it has something to say.
function Group({ title, tasks, empty, ...rest }: RowProps & { title: string; tasks: MarkedTask[]; empty?: string }) {
  if (tasks.length === 0 && !empty) return null;
  return (
    <section className={panel} aria-label={title}>
      <h2 className={sectionHeading}>{title}</h2>
      {tasks.length === 0 ? (
        <p className={`${hint} mt-1`}>{empty}</p>
      ) : (
        <ul className="mt-1 -mb-3 divide-y divide-line">
          {tasks.map((task) => (
            <li key={task.id} className="relative">
              <TaskRow task={task} {...rest} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TaskRow({ task, projectId, userId, people, names, isLeader, othersAgreed, now }: RowProps & { task: MarkedTask }) {
  const isMine = task.current_owner === userId;
  const isOpen = task.status === "open";
  const owner = task.current_owner ? (names[task.current_owner] ?? "Member") : null;
  const range = hoursRange(task.agreed_hours);
  const isEditable = canChange(task.status);
  const isPastWork = !isOpen && task.status !== "assigned"; // submitted at least once
  // Only for the version shown here, with its files. A newer one shows up after a reload.
  const latest = task.versions[0];
  const canReview = !!task.review?.can_vote && task.review.submitted_at === latest?.at && latest.items.length > 0;
  const time = `about ${describeHours(task.agreed_hours)}`;

  return (
    <>
      {/* A link to #edit-… can open these before React loads, which is fine. */}
      <details suppressHydrationWarning className="group/row">
        <summary className="group/title flex cursor-pointer list-none items-center gap-3 py-3 text-sm [&::-webkit-details-marker]:hidden">
          {task.current_owner && owner ? (
            <Avatar id={task.current_owner} name={owner} isMe={isMine} />
          ) : (
            <span className="size-9 shrink-0 rounded-full border border-dashed border-field" aria-hidden="true" />
          )}
          <span
            className={`flex min-w-0 flex-1 flex-col ${
              isOpen ? "sm:pr-36" : "xl:flex-row xl:items-center xl:justify-between xl:gap-4"
            }`}
          >
            <span className="min-w-0">
              <span className="block font-semibold break-words group-hover/title:underline">{task.title}</span>
              <span className="block break-words text-muted">
                {owner && !isMine ? `${owner}, ${time}` : `About ${describeHours(task.agreed_hours)}`}
              </span>
            </span>
            <span className={`shrink-0 ${isOpen ? "" : "xl:text-right"}`}>
              <span className={`block ${task.overdue ? "text-danger" : "text-muted"}`}>
                {task.overdue ? "Was due" : "Due"} {formatManilaShort(task.deadline, now)}
              </span>
              <TimeNote urgency={task.urgency} overdue={task.overdue} isMine={isMine} />
              {canReview && !task.review?.my_choice ? (
                <span className="block font-semibold">Needs your approval</span>
              ) : (
                isPastWork && (
                  <span className={`block ${isMine && task.status === "changes_requested" ? "font-semibold" : "text-muted"}`}>
                    {task.auto_approved ? "Approved automatically" : statuses[task.status]}
                  </span>
                )
              )}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="text-lg leading-none text-muted transition-transform duration-150 group-open/row:rotate-90"
          >
            ›
          </span>
        </summary>

        <div className="space-y-5 pt-1 pb-5 sm:pl-12">
        {isMine && task.review?.changes_reason && (
          <div className="rounded-2xl border border-line bg-side px-4 py-3 text-sm">
            <h3 className="font-semibold">What to change</h3>
            <p className="break-words whitespace-pre-wrap">{task.review.changes_reason}</p>
          </div>
        )}
        {task.versions.length > 0 && (
          <SubmittedWork versions={task.versions} owner={task.current_owner} names={names} now={now}>
            {task.status === "submitted" && (
              <p className="mt-2 text-muted">
                Approved automatically {formatManilaShort(dayAfter(task.versions[0].at), now)}, unless someone asks for
                changes.
              </p>
            )}
          </SubmittedWork>
        )}
        {/* Always there, so it can still say why an answer didn't count. */}
        {!isMine && task.versions.length > 0 && (
          <ReviewWork
            taskId={task.id}
            title={task.title}
            submittedAt={task.versions[0].at}
            canReview={canReview}
            myChoice={task.review?.my_choice ?? null}
            isNamed={isLeader && task.review_mode === "leader"}
          />
        )}
        {/* Always there for the owner, so its window can still say why submitting didn't work. */}
        {isMine && (
          <SubmitWork projectId={projectId} taskId={task.id} title={task.title} status={task.status} />
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {/* The row already says it for the others. */}
          {!isPastWork && (
            <>
              <dt className="text-muted">Status</dt>
              <dd>{statuses[task.status]}</dd>
            </>
          )}
          <dt className="text-muted">Size</dt>
          <dd>{sizes[task.size]}</dd>
          <dt className="text-muted">Difficulty</dt>
          <dd>{difficulties[task.difficulty]}</dd>
          <dt className="text-muted">Hours</dt>
          <dd>
            {task.agreed_hours} (likely {short(range.low)} to {short(range.high)})
          </dd>
        </dl>

        {isEditable && task.urgency === "late" && (
          <p className={errorText}>
            {task.overdue ? "The deadline has passed. " : "There may not be enough time left. "}
            {isLeader
              ? task.overdue
                ? "Move it if the task isn't done yet."
                : "Split the task or move its deadline."
              : task.overdue
                ? "Ask your leader to move it."
                : "Ask your leader to split the task or move its deadline."}
          </p>
        )}

          {isEditable && (
            <details suppressHydrationWarning>
              <summary className={summaryButton}>Edit</summary>
              <div id={`edit-${task.id}`} className="mt-4 scroll-mt-40 space-y-5">
                {othersAgreed > 0 && (
                  <AskAgain>{askAgain(othersAgreed, "a new owner, new hours or a new deadline")}</AskAgain>
                )}
                <ActionForm
                  resetKey={task.agreed_hours}
                  done="Hours saved."
                  action={setTaskHours}
                  button="Save hours"
                  pendingButton="Saving…"
                  buttonClassName={buttonSmall}
                  className="flex items-end gap-2"
                >
                  <input type="hidden" name="task_id" value={task.id} />
                  <label className="min-w-0 flex-1">
                    <span className={label}>Agreed hours</span>
                    <input
                      name="hours"
                      type="number"
                      min={0.25}
                      step={0.25}
                      defaultValue={task.agreed_hours}
                      className={input}
                      required
                    />
                  </label>
                </ActionForm>

                {isLeader && (
                  <>
                    <ActionForm
                      resetKey={task.current_owner}
                      notice={`Owner saved for "${task.title}".`}
                      action={assignTask}
                      button="Save owner"
                      pendingButton="Saving…"
                      buttonClassName={buttonSmall}
                      className="flex items-end gap-2"
                    >
                      <input type="hidden" name="task_id" value={task.id} />
                      <label className="min-w-0 flex-1">
                        <span className={label}>Owner</span>
                        <OwnerSelect people={people} owner={task.current_owner} />
                      </label>
                    </ActionForm>

                    <ActionForm
                      resetKey={[task.title, task.size, task.difficulty, task.deadline].join("|")}
                      action={updateTask}
                      button="Save task"
                      done="Task saved."
                      pendingButton="Saving…"
                      buttonClassName={buttonSmall}
                      className="space-y-4 border-t border-line pt-5"
                    >
                      <input type="hidden" name="task_id" value={task.id} />
                      <TaskFields task={task} />
                      <p className={hint}>Changing the size or difficulty resets the agreed hours.</p>
                    </ActionForm>

                    <ActionForm
                      action={removeTask}
                      button="Remove task"
                      pendingButton="Removing…"
                      buttonClassName={buttonText}
                      notice={`"${task.title}" was removed.`}
                      confirm={`Remove "${task.title}"? ${
                        othersAgreed > 0
                          ? `${askAgain(othersAgreed)} You can bring it back only if one of them disagrees.`
                          : "You can't bring it back."
                      }`}
                    >
                      <input type="hidden" name="task_id" value={task.id} />
                    </ActionForm>
                  </>
                )}
              </div>
            </details>
          )}
        </div>
      </details>

      {/* Outside <summary>, which can't hold a button. It sits on the row, or
          below it on phones and when there's an error to show. */}
      {isOpen && (
        <div className="pb-4 pl-12 sm:not-has-[[role=alert]]:absolute sm:not-has-[[role=alert]]:top-5 sm:not-has-[[role=alert]]:right-7 sm:not-has-[[role=alert]]:p-0">
          <ActionForm
            action={pickTask}
            button="Pick this task"
            pendingButton="Picking…"
            notice={`You picked "${task.title}".`}
            buttonClassName={buttonSmall}
            confirm={
              othersAgreed > 0 ? `Pick "${task.title}"? ${askAgain(othersAgreed)}` : undefined
            }
          >
            <input type="hidden" name="task_id" value={task.id} />
          </ActionForm>
        </div>
      )}
    </>
  );
}

const dayAfter = (time: string) => new Date(Date.parse(time) + 24 * 60 * 60 * 1000).toISOString();

function SubmittedWork({
  versions,
  owner,
  names,
  now,
  children,
}: Pick<MarkedTask, "versions"> & {
  owner: string | null;
  names: Record<string, string>;
  now: number;
  children: ReactNode; // below the latest version
}) {
  const [latest, ...earlier] = versions;
  const about = ({ at, by, late }: typeof latest) => (
    <>
      {formatManilaShort(at, now)}
      {by !== owner && `, by ${names[by] ?? "Member"}`}
      {late && <span className="font-medium text-danger"> · Submitted late</span>}
    </>
  );

  return (
    <div className="text-sm">
      <h3 className="font-semibold">Submitted work</h3>
      <p className="text-muted">{about(latest)}</p>
      <ProofList items={latest.items} />
      {children}
      {earlier.map((version) => (
        <details key={version.at} className="group/version">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
            <span
              aria-hidden="true"
              className="text-lg leading-none transition-transform duration-150 group-open/version:rotate-90"
            >
              ›
            </span>
            <span>Earlier version, {about(version)}</span>
          </summary>
          <ProofList items={version.items} />
        </details>
      ))}
    </div>
  );
}

function ProofList({ items }: Pick<MarkedTask["versions"][number], "items">) {
  return (
    <ul className="mt-2 divide-y divide-line border-y border-line">
      {items.map(({ id, url, storage_path }) => {
        const opens = !storage_path || opensInBrowser(storage_path);
        return (
          <li key={id}>
            {/* Not next/link, which could ask for the file before anyone opens it. */}
            <a
              href={url ?? `/proof/${id}`}
              target={opens ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-3 py-2 hover:underline"
            >
              {url ? <LinkIcon /> : <FileIcon />}
              <span className="min-w-0 flex-1 truncate">
                {storage_path ? proofName(storage_path) : url?.replace(/^https?:\/\//i, "")}
              </span>
              <span className="shrink-0 text-muted">{opens ? "Open" : "Download"}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

const askAgain = (count: number, change = "this change") =>
  `${count} ${count === 1 ? "person has" : "people have"} agreed on the tasks. They'll be asked about ${change}.`;

function AskAgain({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-gold/40 bg-gold-pale px-4 py-3 text-sm text-gold-ink">
      {children}
    </p>
  );
}

function TaskFields({ task }: { task?: Task }) {
  return (
    <>
      <label className="block">
        <span className={label}>Task</span>
        <input name="title" defaultValue={task?.title} maxLength={120} className={input} required />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Size</span>
          <select name="size" defaultValue={task?.size ?? "M"} className={input}>
            {Object.entries(sizes).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={label}>Difficulty</span>
          <select name="difficulty" defaultValue={task?.difficulty ?? "medium"} className={input}>
            {Object.entries(difficulties).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className={label}>
          Deadline <span className="font-normal text-muted">(Philippine time)</span>
        </span>
        <input
          name="deadline"
          type="datetime-local"
          defaultValue={task && utcToManila(task.deadline)}
          className={input}
          required
        />
      </label>
    </>
  );
}

function OwnerSelect({ people, owner }: { people: Person[]; owner?: string | null }) {
  return (
    <select name="owner" defaultValue={owner ?? ""} className={input}>
      <option value="">Open for anyone to pick</option>
      {people.map((person) => (
        <option key={person.id} value={person.id}>
          {person.name}
        </option>
      ))}
    </select>
  );
}
