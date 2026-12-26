export const sizeHours = { S: 1, M: 3, L: 5 };
export const difficultyFactor = { easy: 0.75, medium: 1, hard: 1.25 };

export type Size = keyof typeof sizeHours;
export type Difficulty = keyof typeof difficultyFactor;

// A task with more agreed hours than this must be split.
export const maxAgreedHours = 8;

export function estimateHours(size: Size, difficulty: Difficulty): number {
  return sizeHours[size] * difficultyFactor[difficulty];
}

export function hoursRange(hours: number) {
  return { low: hours * 0.75, high: hours * 1.25 };
}

// "3 hours", "2.5 hours" or "45 minutes". Rounds up to the half hour from 1 hour on.
export function describeHours(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)} minutes`;
  const rounded = Math.ceil(hours * 2) / 2;
  return `${rounded} ${rounded === 1 ? "hour" : "hours"}`;
}

// The latest time to begin and still finish, if the work takes the high end of
// the range. The database checks the same rule in check_task_hours.
export function lastSafeStart(deadline: Date | string, agreedHours: number): Date {
  return new Date(new Date(deadline).getTime() - hoursRange(agreedHours).high * 60 * 60 * 1000);
}

export type Urgency = "calm" | "soon" | "late";

// What a task's owner is told.
export const startNote = { calm: "", soon: "Start now", late: "Start now, time is running out" };

// "late" once the last safe start has passed, "soon" from a day before it.
export function urgency(deadline: Date | string, agreedHours: number, now: number): Urgency {
  const untilStart = lastSafeStart(deadline, agreedHours).getTime() - now;
  if (untilStart < 0) return "late";
  return untilStart < 24 * 60 * 60 * 1000 ? "soon" : "calm";
}
