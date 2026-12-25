import { assignTask, createTask, pickTask, removeTask, setTaskHours, updateTask } from "@/app/actions";
import {
  hoursRange,
  lastSafeStart,
  lastSafeStartPassed,
  type Difficulty,
  type Size,
} from "@/lib/estimate";
import { formatManila, utcToManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { buttonSmall, buttonText, errorText, hint, input, label, sectionHeading } from "@/components/ui";

export type Task = {
  id: string;
  title: string;
  current_owner: string | null;
  size: Size;
  difficulty: Difficulty;
  agreed_hours: number;
  deadline: string;
  status: "open" | "assigned" | "submitted" | "approved" | "changes_requested";
};

export type Person = { id: string; name: string };

const sizes = { S: "Small", M: "Medium", L: "Large" };
const difficulties = { easy: "Easy", medium: "Medium", hard: "Hard" };
const statuses = {
  open: "Open",
  assigned: "Assigned",
  submitted: "Submitted",
  approved: "Approved",
  changes_requested: "Changes requested",
};

const short = (hours: number) => Number(hours.toFixed(1));

type Props = {
  projectId: string;
  tasks: Task[];
  people: Person[]; // active members, who can own a task
  names: Record<string, string>; // everyone's name by user id
  isLeader: boolean;
  confirmations: number; // how many people a change would ask to confirm again
};

export function Tasks({ projectId, tasks, people, names, isLeader, confirmations }: Props) {
  return (
    <section className="mt-8" aria-labelledby="tasks-heading">
      <h2 id="tasks-heading" className={sectionHeading}>
        Tasks
      </h2>
      {tasks.length === 0 && (
        <p className={`${hint} mt-2`}>
          {isLeader ? "No tasks yet. Add the first one below." : "No tasks yet. Your leader adds them."}
        </p>
      )}
      <ul className="mt-2 divide-y divide-line border-y border-line empty:hidden">
        {tasks.map((task) => (
          <li key={task.id}>
            <TaskRow
              task={task}
              people={people}
              names={names}
              isLeader={isLeader}
              confirmations={confirmations}
            />
          </li>
        ))}
      </ul>
      {isLeader && (
        <details className="mt-3">
          <summary className={`${buttonText} cursor-pointer py-2`}>Add a task</summary>
          {confirmations > 0 && <ConfirmAgain count={confirmations}>Adding a task</ConfirmAgain>}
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
        </details>
      )}
    </section>
  );
}

function TaskRow({
  task,
  people,
  names,
  isLeader,
  confirmations,
}: Omit<Props, "projectId" | "tasks"> & { task: Task }) {
  const owner = task.current_owner ? (names[task.current_owner] ?? "Member") : "Open";
  const range = hoursRange(task.agreed_hours);
  const canChange = task.status !== "submitted" && task.status !== "approved";

  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-start gap-3 py-3 text-sm [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="text-muted group-open:rotate-90">
          ›
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{task.title}</span>
          <span className="block text-muted">Due {formatManila(task.deadline)}</span>
        </span>
        <span className="max-w-[40%] text-right break-words text-muted">{owner}</span>
      </summary>

      <div className="space-y-5 pb-5 pl-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted">Status</dt>
          <dd>{statuses[task.status]}</dd>
          <dt className="text-muted">Size</dt>
          <dd>{sizes[task.size]}</dd>
          <dt className="text-muted">Difficulty</dt>
          <dd>{difficulties[task.difficulty]}</dd>
          <dt className="text-muted">Hours</dt>
          <dd>
            {task.agreed_hours} (likely {short(range.low)} to {short(range.high)})
          </dd>
          <dt className="text-muted">Start by</dt>
          <dd>{formatManila(lastSafeStart(task.deadline, task.agreed_hours))}</dd>
        </dl>

        {canChange && lastSafeStartPassed(task.deadline, task.agreed_hours) && (
          <p className={errorText}>
            There may not be enough time left. Split the task or move its deadline.
          </p>
        )}

        {canChange && confirmations > 0 && (
          <ConfirmAgain count={confirmations}>Changing the owner, hours or deadline</ConfirmAgain>
        )}

        {task.status === "open" && (
          <ActionForm
            action={pickTask}
            button="Pick this task"
            pendingButton="Picking…"
            buttonClassName={buttonSmall}
          >
            <input type="hidden" name="task_id" value={task.id} />
          </ActionForm>
        )}

        {canChange && (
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
        )}

        {canChange && isLeader && (
          <>
            <ActionForm
              resetKey={task.current_owner}
              done="Owner saved."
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

            <details>
              <summary className={`${buttonText} cursor-pointer py-2`}>Edit task</summary>
              <ActionForm
                resetKey={[task.title, task.size, task.difficulty, task.deadline].join("|")}
                action={updateTask}
                button="Save task"
                done="Task saved."
                pendingButton="Saving…"
                buttonClassName={buttonSmall}
                className="mt-3 space-y-4"
              >
                <input type="hidden" name="task_id" value={task.id} />
                <TaskFields task={task} />
                <p className={hint}>Changing the size or difficulty resets the agreed hours.</p>
              </ActionForm>
            </details>

            <ActionForm
              action={removeTask}
              button="Remove task"
              pendingButton="Removing…"
              buttonClassName={`${buttonText} py-2`}
              confirm={`Remove "${task.title}"? You can't bring it back.${
                confirmations > 0 ? " The group will need to confirm the plan again." : ""
              }`}
            >
              <input type="hidden" name="task_id" value={task.id} />
            </ActionForm>
          </>
        )}
      </div>
    </details>
  );
}

function ConfirmAgain({ count, children }: { count: number; children: string }) {
  return (
    <p className="rounded-2xl border border-gold/40 bg-gold-pale px-4 py-3 text-sm text-gold-ink">
      {count} {count === 1 ? "person has" : "people have"} confirmed the plan. {children} means the group
      confirms again.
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
