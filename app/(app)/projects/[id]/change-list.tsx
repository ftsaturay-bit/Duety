"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { answerPlanChanges, restoreTask } from "@/app/actions";
import { keyOf, stillAsked, toAnswers, waitingRows, withoutTasks, type PlanChange } from "@/lib/plan-changes";
import { ActionForm } from "@/components/action-form";
import { Heads, headsRow } from "@/components/heads";
import {
  buttonChoice,
  buttonPrimary,
  buttonSecondary,
  buttonSmall,
  errorText,
  hint,
  scrollList,
} from "@/components/ui";
import type { Person } from "./tasks";

export type TaskChange = {
  taskId: string;
  title: string;
  lines: string[]; // what changed, in plain words
  mine: PlanChange[]; // what this person still has to answer, or said no to
  agreed: Person[];
  disagreed: Person[];
  waiting: Person[];
  fix: "edit" | "restore" | null; // what the leader can do about a no
};

type Props = {
  projectId: string;
  userId: string;
  isFirstTime: boolean; // they answer all tasks at once with "I agree" instead
  changes: TaskChange[];
};

const undoSeconds = 6;
const notSaved = "We couldn't save your answer. Check your internet and try again.";

const rowStyle = "flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden";
const arrowStyle = "text-lg leading-none text-muted transition-transform duration-150";

const needsAnswer = (change: TaskChange) => change.mine.some((row) => !row.refused);

async function send(projectId: string, rows: PlanChange[], agree: boolean) {
  const data = new FormData();
  data.set("project_id", projectId);
  data.set("answers", JSON.stringify(toAnswers(rows, agree)));
  try {
    return await answerPlanChanges("", data);
  } catch (error) {
    unstable_rethrow(error); // Next.js uses errors for redirects
    return notSaved;
  }
}

// The changed tasks with everyone's answers. A no saves at once. A yes can be
// undone for a few seconds, then it's saved.
export function ChangeList({ projectId, userId, isFirstTime, changes }: Props) {
  // Tasks with nothing left to do sit behind "Already answered". That's decided
  // once, so a task doesn't move away while the person answers it.
  const [done] = useState(() =>
    changes.filter((change) => !needsAnswer(change) && !change.fix).map(({ taskId }) => taskId),
  );
  const isDone = (change: TaskChange) => done.includes(change.taskId) && !needsAnswer(change) && !change.fix;
  const answered = isFirstTime ? [] : changes.filter(isDone);
  const current = changes.filter((change) => !answered.includes(change));

  const [yes, setYes] = useState<PlanChange[]>([]); // not saved yet
  const [error, setError] = useState("");
  const [saidNo, setSaidNo] = useState(false); // saved, for screen readers
  const [saving, startSaving] = useTransition();
  const list = useRef<HTMLUListElement>(null);
  const unsaved = useRef<PlanChange[]>([]);

  const save = useCallback(
    (rows: PlanChange[], agree: boolean) => {
      if (agree) unsaved.current = [];
      startSaving(async () => {
        const message = await send(projectId, rows, agree);
        startSaving(() => {
          // A saved yes leaves the error of an earlier no on screen.
          setError((old) => message || (agree ? old : ""));
          if (agree) setYes([]);
          else setSaidNo(!message);
        });
      });
    },
    [projectId],
  );

  // Every new yes or undo starts the wait again, and they're saved together.
  useEffect(() => {
    unsaved.current = yes;
    if (yes.length === 0) return;
    const timer = setTimeout(() => {
      if (unsaved.current.length > 0) save(yes, true); // unless it was sent early
    }, undoSeconds * 1000);
    return () => clearTimeout(timer);
  }, [yes, save]);

  // Saves a waiting yes early when the browser may close the page, or when
  // another form is sent: signing out would make it too late.
  useEffect(() => {
    const saveNow = () => {
      if (unsaved.current.length > 0) save(unsaved.current, true);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    document.addEventListener("visibilitychange", onHide);
    document.addEventListener("submit", saveNow, true);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      document.removeEventListener("submit", saveNow, true);
    };
  }, [save]);

  // Closing or reloading would cut the save off, so the browser asks first.
  const isUnsaved = yes.length > 0 || saving;
  useEffect(() => {
    if (!isUnsaved) return;
    const onClose = (event: BeforeUnloadEvent) => {
      if (unsaved.current.length > 0) save(unsaved.current, true);
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onClose);
    return () => window.removeEventListener("beforeunload", onClose);
  }, [isUnsaved, save]);

  // Going to another page doesn't lose a yes that is still waiting. Next.js keeps
  // this list hidden and shows it again later, so it also forgets what it sent.
  useEffect(
    () => () => {
      if (unsaved.current.length > 0) void send(projectId, unsaved.current, true);
      unsaved.current = [];
      setYes([]);
      setError("");
      setSaidNo(false);
    },
    [projectId],
  );

  // The pressed button may disappear, so the keyboard keeps its place in the list.
  const keepFocus = () => list.current?.focus({ preventScroll: true });

  function sayYes(rows: PlanChange[]) {
    keepFocus();
    setError("");
    setSaidNo(false);
    setYes(stillAsked(rows, changes.flatMap((change) => change.mine)));
  }

  function sayNo(rows: PlanChange[]) {
    keepFocus();
    setSaidNo(false);
    setYes(withoutTasks(yes, rows));
    save(rows, false);
  }

  const yesKeys = new Set(yes.map(keyOf));
  const saidYes = (rows: PlanChange[]) => rows.length > 0 && rows.every((row) => yesKeys.has(keyOf(row)));
  const waiting = isFirstTime ? [] : waitingRows(changes.map((change) => change.mine), yes);
  const toAnswer = waiting.length;
  const left = waiting.flat();

  const show = (change: TaskChange) => (
    <li key={change.taskId}>
      <ChangedTask
        change={change}
        userId={userId}
        canAnswer={!isFirstTime && change.mine.length > 0}
        saidYes={saidYes(change.mine)}
        saving={saving}
        onYes={() => sayYes([...yes, ...change.mine.filter((row) => !yesKeys.has(keyOf(row)))])}
        onNo={() => sayNo(change.mine)}
        onUndo={() => sayYes(yes.filter((row) => row.task_id !== change.taskId))}
      />
    </li>
  );

  return (
    <div>
      <p className={`${hint} mt-2`}>
        {toAnswer > 0
          ? `${toAnswer} ${toAnswer === 1 ? "change needs" : "changes need"} your answer`
          : `${changes.length} ${changes.length === 1 ? "task" : "tasks"} changed`}
      </p>
      <p role="status" className="sr-only">
        {yes.length > 0 && `You agreed. You can undo it for ${undoSeconds} seconds.`}
        {saidNo && yes.length === 0 && "You disagreed."}
      </p>
      <ul ref={list} tabIndex={0} aria-label="Changed tasks" className={`${scrollList} mt-2 max-h-[34rem]`}>
        {current.map(show)}
        {answered.length > 0 && (
          <li>
            <details className="group/done text-sm">
              <summary className={`${rowStyle} text-muted`}>
                <span className="flex-1">Already answered ({answered.length})</span>
                <span aria-hidden="true" className={`${arrowStyle} group-open/done:rotate-90`}>
                  ›
                </span>
              </summary>
              <ul className="divide-y divide-line border-t border-line pl-3">{answered.map(show)}</ul>
            </details>
          </li>
        )}
      </ul>
      {/* These two answer only what's left, so a yes above keeps its Undo. */}
      {toAnswer > 1 && (
        <div className="mt-2 grid gap-2">
          <button
            type="button"
            className={buttonPrimary}
            disabled={saving}
            onClick={() => sayYes([...yes, ...left])}
          >
            Agree to all
          </button>
          <button type="button" className={buttonSecondary} disabled={saving} onClick={() => sayNo(left)}>
            Disagree with all
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className={`${errorText} mt-2`}>
          {error}
        </p>
      )}
    </div>
  );
}

type TaskProps = {
  change: TaskChange;
  userId: string;
  canAnswer: boolean;
  saidYes: boolean; // still has its Undo
  saving: boolean;
  onYes: () => void;
  onNo: () => void;
  onUndo: () => void;
};

function ChangedTask({ change, userId, canAnswer, saidYes, saving, onYes, onNo, onUndo }: TaskProps) {
  const { taskId, title, lines, fix } = change;
  const isWaiting = canAnswer && !saidYes && needsAnswer(change);

  // A yes moves your head over right away.
  const me = [...change.disagreed, ...change.waiting].filter(({ id }) => saidYes && id === userId);
  const others = (people: Person[]) => people.filter((person) => !me.includes(person));
  const agreed = [...change.agreed, ...me];

  return (
    <details className="group/task text-sm">
      <summary className={`${rowStyle} group/title`}>
        <span className="min-w-0 flex-1 break-words">
          <span className="block font-semibold group-hover/title:underline">{title}</span>
          {lines.map((line) => (
            <span key={line} className="block text-muted">
              {line}
            </span>
          ))}
        </span>
        <span aria-hidden="true" className={`${arrowStyle} group-open/task:rotate-90`}>
          ›
        </span>
      </summary>

      <div className="space-y-3 pb-4">
        {saidYes ? (
          <button type="button" className={`${buttonSmall} w-full`} disabled={saving} onClick={onUndo}>
            Undo
          </button>
        ) : (
          canAnswer && (
            <div className="flex gap-2">
              <button type="button" className={buttonChoice} disabled={saving} onClick={onYes}>
                Agree
              </button>
              <button
                type="button"
                className={buttonChoice}
                aria-pressed={!isWaiting}
                disabled={saving}
                onClick={onNo}
              >
                Disagree
              </button>
            </div>
          )
        )}
        <div className={headsRow}>
          <Heads label="Agreed" people={agreed} userId={userId} />
          <Heads label="Disagreed" people={others(change.disagreed)} userId={userId} />
          <Heads label="No answer yet" people={others(change.waiting)} userId={userId} />
        </div>
        {fix === "edit" && (
          // Going to an id inside closed <details> opens them.
          <a href={`#edit-${taskId}`} className={`${buttonSmall} inline-flex items-center`}>
            Edit task
          </a>
        )}
        {fix === "restore" && (
          <ActionForm
            action={restoreTask}
            button="Bring back"
            pendingButton="Bringing back…"
            buttonClassName={buttonSmall}
          >
            <input type="hidden" name="task_id" value={taskId} />
          </ActionForm>
        )}
      </div>
    </details>
  );
}
