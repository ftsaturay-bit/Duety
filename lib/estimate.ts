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

// The latest time to begin and still finish, if the work takes the high end of
// the range. The database checks the same rule in check_task_hours.
export function lastSafeStart(deadline: Date | string, agreedHours: number): Date {
  return new Date(new Date(deadline).getTime() - hoursRange(agreedHours).high * 60 * 60 * 1000);
}

export function lastSafeStartPassed(deadline: Date | string, agreedHours: number): boolean {
  return lastSafeStart(deadline, agreedHours).getTime() < Date.now();
}
