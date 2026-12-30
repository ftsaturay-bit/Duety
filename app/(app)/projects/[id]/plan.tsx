import { answerPlanChanges } from "@/app/actions";
import { changeText, describeChange, groupByTask, toAnswers, type PlanChange } from "@/lib/plan-changes";
import { formatManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Heads, headsRow } from "@/components/heads";
import { TasksIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { buttonPrimary, hint, panel, sectionHeading } from "@/components/ui";
import { ChangeList, type TaskChange } from "./change-list";
import type { Person } from "./tasks";

type PlanProps = {
  projectId: string;
  userId: string;
  isLeader: boolean;
  confirmedAt: string | null;
  people: Person[]; // active members
  names: Record<string, string>;
  confirmed: string[]; // user ids of the people who confirmed
  needed: number;
  changes: PlanChange[]; // what every member still has to answer
  editable: string[]; // ids of the tasks that can still be changed
};

export function Plan(props: PlanProps) {
  const { projectId, userId, isLeader, confirmedAt, people, names, confirmed, needed, changes, editable } = props;
  const mine = changes.filter((change) => change.user_id === userId);
  const isFirstTime = mine.some((change) => change.first_time);

  const pick = (ids: string[]) => people.filter((person) => ids.includes(person.id));
  const tasks = groupByTask(changes, people.map((person) => person.id), userId).map(
    ({ shown, agreed, disagreed, waiting, ...task }): TaskChange => ({
      ...task,
      lines: shown.map((row) => changeText(row.field, describeChange(row, { ...names, [userId]: "You" }))),
      agreed: pick(agreed),
      disagreed: pick(disagreed),
      waiting: pick(waiting),
      fix:
        !isLeader || disagreed.length === 0
          ? null
          : shown.some((row) => row.field === "removed")
            ? "restore"
            : editable.includes(task.taskId)
              ? "edit"
              : null,
    }),
  );

  return (
    <section className={panel} aria-labelledby="plan-heading">
      <div className="flex items-center gap-3">
        <Tile>
          <TasksIcon />
        </Tile>
        <h2 id="plan-heading" className={sectionHeading}>
          Agree on the tasks
        </h2>
      </div>
      {/* Also after the group agreed, for someone who joined late. */}
      {isFirstTime && (
        <div className="mt-3 mb-4">
          <p className={`${hint} mb-3`}>
            Agree if you&apos;re okay with who does what, the hours and the deadlines.
          </p>
          <ActionForm
            action={answerPlanChanges}
            button="I agree"
            pendingButton="Saving…"
            buttonClassName={buttonPrimary}
          >
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="answers" value={JSON.stringify(toAnswers(mine, true))} />
          </ActionForm>
        </div>
      )}
      {tasks.length > 0 && (
        <ChangeList projectId={projectId} userId={userId} isFirstTime={isFirstTime} changes={tasks} />
      )}

      <p className="mt-4 text-sm">
        {confirmedAt
          ? `The group agreed on ${formatManila(confirmedAt)}.`
          : `${confirmed.length} of the ${needed} needed have agreed`}
      </p>
      {tasks.length === 0 && (
        <>
          <div className={`${headsRow} mt-3`}>
            <Heads label="Agreed" people={pick(confirmed)} userId={userId} />
            <Heads label="No answer yet" people={people.filter(({ id }) => !confirmed.includes(id))} userId={userId} />
          </div>
          <p className={`${hint} mt-3`}>You&apos;ll be asked if a task changes.</p>
        </>
      )}
    </section>
  );
}
