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
