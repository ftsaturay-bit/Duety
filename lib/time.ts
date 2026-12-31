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

const manilaClock = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  weekday: "long",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

// The current day and time, e.g. for a clock: "Tuesday, March 10 at 8:00 PM".
export function formatManilaClock(time: number): string {
  return manilaClock.format(time);
}

// The time until a deadline, split up for the countdown. All zeros once it has passed.
export function timeLeft(deadline: string, now: number) {
  const seconds = Math.max(0, Math.floor((Date.parse(deadline) - now) / 1000));
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor(seconds / 3600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}

export function greeting(now: number): string {
  const hour = Number(utcToManila(new Date(now).toISOString()).slice(11, 13));
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const manilaShort = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", ...options });
const clockTime = manilaShort({ hour: "numeric", minute: "2-digit" });
const weekday = manilaShort({ weekday: "short" });
const monthDay = manilaShort({ month: "short", day: "numeric" });

// Just the time, e.g. "8:00 PM".
export function formatManilaTime(value: string): string {
  return clockTime.format(Date.parse(value));
}

// Just the day: "today", "yesterday", "Fri" (in the next week) or "Jan 2".
export function formatManilaDay(value: string, now: number): string {
  const time = Date.parse(value);
  const dayNumber = (ms: number) => Math.floor((ms + 8 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000));
  const days = dayNumber(time) - dayNumber(now);
  const near: Record<number, string> = { [-1]: "yesterday", 0: "today", 1: "tomorrow" };
  return near[days] ?? (days > 1 && days < 7 ? weekday.format(time) : monthDay.format(time));
}

// A shorter date for lists: "today, 9:05 PM", "Fri, 6:00 PM" or "Jan 2, 7:00 PM".
export function formatManilaShort(value: string, now: number): string {
  return `${formatManilaDay(value, now)}, ${formatManilaTime(value)}`;
}

// "Just now", "20 min ago", "3 hr ago", then the date.
export function timeAgo(value: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(value)) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  return monthDay.format(Date.parse(value));
}

// How long until work submitted at `value` is approved by itself, 24 hours later:
// "in 8 hours", "in 1 hour" or "in less than an hour".
export function hoursLeft(value: string, now: number): string {
  const hours = Math.floor((Date.parse(value) - now) / 3_600_000) + 24;
  return hours < 1 ? "in less than an hour" : `in ${hours} ${hours === 1 ? "hour" : "hours"}`;
}
