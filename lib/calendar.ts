// Dates here are "2027-01-04" and months are "2027-01", so they never shift with a time zone.
const day = 24 * 60 * 60 * 1000;

export function addDays(date: string, count: number): string {
  return new Date(Date.parse(date) + count * day).toISOString().slice(0, 10);
}

export function shiftMonth(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

// Every day a month's page shows: whole weeks from Sunday to Saturday, so a few
// days of the months around it come along.
export function monthDays(month: string): string[] {
  const first = `${month}-01`;
  const before = new Date(first).getUTCDay();
  const length = new Date(Date.parse(`${shiftMonth(month, 1)}-01`) - day).getUTCDate();
  const total = Math.ceil((before + length) / 7) * 7;
  return Array.from({ length: total }, (_, i) => addDays(first, i - before));
}

// The day to open when a month comes up: today, or else the first day with something due.
export function openingDay(month: string, today: string, dueDates: string[]): string {
  if (today.startsWith(month)) return today;
  return dueDates.filter((date) => date.startsWith(month)).sort()[0] ?? `${month}-01`;
}
