import { describeHours } from "./estimate";
import { formatManilaShort } from "./time";

// One row of the plan_changes view: something this person still has to agree on.
export type PlanChange = {
  project_id: string;
  user_id: string;
  task_id: string;
  title: string;
  field: "owner" | "hours" | "deadline" | "added" | "removed";
  old_value: string | null;
  new_value: string | null;
  refused: boolean; // they said no to this new value
  first_time: boolean; // they never agreed in this project
};

export type TaskParts = { owner: string; hours: string; deadline: string };
type Display = { title: string; from: string | TaskParts | null; to: string | TaskParts | null };

// A change in plain words. An added task has only `to` and a removed one only
// `from`, both with the owner, hours and deadline apart.
export function describeChange(
  row: PlanChange,
  names: Record<string, string>,
  now = Date.now(),
): Display {
  const owner = (id: string | null) => (id ? (names[id] ?? "Member") : "Open");
  const parts = (json: string | null): TaskParts => {
    const task = JSON.parse(json!) as { owner: string | null; hours: number; deadline: string };
    return {
      owner: owner(task.owner),
      hours: describeHours(task.hours),
      deadline: formatManilaShort(task.deadline, now),
    };
  };
  const { title, field, old_value, new_value } = row;

  switch (field) {
    case "owner":
      return { title, from: owner(old_value), to: owner(new_value) };
    case "hours": {
      // Exact, because this is the number people say yes or no to.
      const [from, to] = [old_value, new_value].map((value) => {
        const hours = Number(value);
        return hours < 1 ? describeHours(hours) : `${hours} ${hours === 1 ? "hour" : "hours"}`;
      });
      return { title, from, to };
    }
    case "deadline":
      return {
        title,
        from: formatManilaShort(old_value!, now),
        to: formatManilaShort(new_value!, now),
      };
    case "added":
      return { title, from: null, to: parts(new_value) };
    case "removed":
      return { title, from: parts(old_value), to: null };
  }
}

const clockTime = /, \d{1,2}:\d\d\s[AP]M$/i;

// The same change, as short as possible: the task list has the rest.
export function changeText(field: PlanChange["field"], { from, to }: Omit<Display, "title">): string {
  if (field === "removed") return "Removed";
  if (to && typeof to === "object") {
    return to.owner === "Open" ? "New task, open to pick" : `New task for ${to.owner}`;
  }
  if (field === "deadline" && typeof from === "string" && typeof to === "string") {
    const sameTime = clockTime.exec(from)?.[0] === clockTime.exec(to)?.[0];
    const short = (deadline: string) => (sameTime ? deadline.replace(clockTime, "") : deadline);
    return `Due ${short(from)} → ${short(to)}`;
  }
  return `${from} → ${to}`;
}

// What answerPlanChanges sends for the rows on screen. The database compares
// new_value with the current one, so it goes back unchanged.
export function toAnswers(rows: PlanChange[], agree: boolean) {
  return rows.map(({ task_id, field, new_value }) => ({ task_id, field, new_value, agree }));
}

// Includes the new value, so a yes never carries over to a newer version.
export const keyOf = (row: PlanChange) => [row.task_id, row.field, row.new_value].join("|");

// What "Agree to all" and "Disagree with all" cover: this person's changes, for
// the tasks still waiting for an answer. `mine` has one list per task. A task
// they already answered is left alone, so "all" never turns an earlier no into a yes.
export function waitingRows(mine: PlanChange[][], yes: PlanChange[]): PlanChange[][] {
  const said = new Set(yes.map(keyOf));
  return mine
    .filter((rows) => rows.some((row) => !row.refused && !said.has(keyOf(row))))
    .map((rows) => rows.filter((row) => !said.has(keyOf(row))));
}

// A later answer to a task replaces the yes that was still waiting to be saved.
export function withoutTasks(yes: PlanChange[], answered: PlanChange[]): PlanChange[] {
  const tasks = new Set(answered.map((row) => row.task_id));
  return yes.filter((row) => !tasks.has(row.task_id));
}

// Leaves out a yes to a version that has changed since. The database takes one
// answer per change, so an old and a new yes together would be refused.
export function stillAsked(yes: PlanChange[], mine: PlanChange[]): PlanChange[] {
  const asked = new Set(mine.map(keyOf));
  return yes.filter((row) => asked.has(keyOf(row)));
}

// How many other people get asked when something changes: everyone who ever
// agreed, also when they still have an earlier change to answer.
export function countAgreedBefore(rows: PlanChange[], confirmed: string[], userId: string): number {
  const people = new Set([...confirmed, ...rows.filter((row) => !row.first_time).map((row) => row.user_id)]);
  people.delete(userId);
  return people.size;
}

// Everyone's answers, one entry per changed task. `rows` holds every member's
// plan_changes. A task stays until everyone who agreed before has agreed to it.
export function groupByTask(rows: PlanChange[], people: string[], userId: string) {
  const firstTimers = new Set(rows.filter((row) => row.first_time).map((row) => row.user_id));
  const changed = rows.filter((row) => !row.first_time);

  return [...new Set(changed.map((row) => row.task_id))].map((taskId) => {
    const own = changed.filter((row) => row.task_id === taskId);
    const of = (id: string) => own.filter((row) => row.user_id === id);
    const disagreed = people.filter((id) => of(id).some((row) => row.refused));
    const agreed = people.filter((id) => !firstTimers.has(id) && of(id).length === 0);
    return {
      taskId,
      title: own[0].title,
      mine: of(userId), // empty once this person has agreed
      // People can have agreed to different versions, so this person's own change comes first.
      shown: of(userId).length > 0 ? of(userId) : of(own[0].user_id),
      agreed,
      disagreed,
      waiting: people.filter((id) => !agreed.includes(id) && !disagreed.includes(id)),
    };
  });
}
