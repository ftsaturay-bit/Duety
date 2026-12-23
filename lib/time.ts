const manila = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

// Show a UTC time (Date or ISO string) in Philippine time, e.g. "Jan 2, 2026, 7:30 AM".
export function formatManila(value: Date | string): string {
  return manila.format(typeof value === "string" ? new Date(value) : value);
}

// Read a datetime-local value ("2026-03-10T10:15") as Philippine time and
// return it as a UTC ISO string, or null if it isn't a real date and time.
export function manilaToUtc(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}:00Z`);
  // Date rolls Feb 30 over to March, so check the value survives unchanged.
  if (Number.isNaN(time) || !new Date(time).toISOString().startsWith(value)) return null;
  return new Date(time - 8 * 60 * 60 * 1000).toISOString();
}

// The reverse, for filling in a datetime-local field from a stored time.
export function utcToManila(value: string): string {
  return new Date(Date.parse(value) + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
}
