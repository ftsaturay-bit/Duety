"use client";

import { useState } from "react";
import { monthDays, openingDay, shiftMonth } from "@/lib/calendar";
import type { Tint } from "@/lib/colors";
import { ProjectRow } from "@/components/project-row";
import { buttonChoice, buttonSmall, hint, panel, sectionHeading } from "@/components/ui";

export type Entry = {
  id: string;
  projectId: string;
  title: string;
  note: string;
  isMine: boolean;
  tint?: Tint;
  date: string; // in Philippine time, like the time
  time: string;
};

// Dates have no time zone of their own, so they are read and shown as UTC.
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", ...options });
  return (date: string) => formatter.format(new Date(date));
};
const monthName = format({ month: "long", year: "numeric" });
const weekday = format({ weekday: "short" });
const fullDay = format({ weekday: "long", month: "long", day: "numeric" });

export function Month({ entries, today }: { entries: Entry[]; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [everyone, setEveryone] = useState(false);

  const shown = entries.filter((entry) => everyone || entry.isMine);
  const dueOn = (date: string) => shown.filter((entry) => entry.date === date);
  const days = monthDays(month);
  const due = dueOn(selected);

  function turn(count: number) {
    const next = shiftMonth(month, count);
    setMonth(next);
    setSelected(openingDay(next, today, shown.map((entry) => entry.date)));
  }

  return (
    <div className="mt-5 grid gap-4">
      <section className={panel} aria-labelledby="month-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" className={buttonSmall} aria-label="Previous month" onClick={() => turn(-1)}>
              ‹
            </button>
            <h2 id="month-heading" aria-live="polite" className={`${sectionHeading} w-40 text-center`}>
              {monthName(`${month}-01`)}
            </h2>
            <button type="button" className={buttonSmall} aria-label="Next month" onClick={() => turn(1)}>
              ›
            </button>
          </div>
          <div role="group" aria-label="Whose tasks" className="flex w-full gap-2 sm:w-56">
            <button
              type="button"
              className={buttonChoice}
              aria-pressed={!everyone}
              onClick={() => setEveryone(false)}
            >
              Mine
            </button>
            <button
              type="button"
              className={buttonChoice}
              aria-pressed={everyone}
              onClick={() => setEveryone(true)}
            >
              Everyone
            </button>
          </div>
        </div>

        <div aria-hidden="true" className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted">
          {days.slice(0, 7).map((date) => (
            <span key={date}>{weekday(date)}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((date) => {
            const own = dueOn(date);
            const isToday = date === today;
            return (
              <button
                key={date}
                type="button"
                aria-pressed={date === selected}
                aria-current={isToday ? "date" : undefined}
                aria-label={`${fullDay(date)}${own.length > 0 ? `, ${own.length} due` : ""}`}
                onClick={() => setSelected(date)}
                className="flex h-14 min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl border border-line p-1 text-xs transition-colors duration-150 hover:bg-soft aria-pressed:border-main aria-pressed:ring-1 aria-pressed:ring-main lg:h-24 lg:items-stretch lg:p-1.5"
              >
                <span
                  className={`grid size-6 shrink-0 place-items-center rounded-lg ${
                    isToday ? "bg-main font-semibold text-on-main" : date.startsWith(month) ? "" : "text-muted"
                  }`}
                >
                  {Number(date.slice(8))}
                </span>
                {/* Names need room, so smaller screens get dots. */}
                <span className="flex gap-1 lg:hidden">
                  {own.slice(0, 3).map((entry) => (
                    <span key={entry.id} className={`size-2 rounded-full ${entry.tint?.dot}`} />
                  ))}
                </span>
                {own.slice(0, own.length > 2 ? 1 : 2).map((entry) => (
                  <span
                    key={entry.id}
                    className={`hidden truncate rounded-md px-1.5 py-0.5 text-left lg:block ${entry.tint?.tile}`}
                  >
                    {entry.title}
                  </span>
                ))}
                {own.length > 2 && (
                  <span className="hidden px-1.5 text-left text-muted lg:block">+{own.length - 1} more</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className={panel} aria-labelledby="day-heading" aria-live="polite">
        <h2 id="day-heading" className={sectionHeading}>
          {selected === today ? "Today" : fullDay(selected)}
        </h2>
        {due.length === 0 ? (
          <p className={`${hint} mt-1`}>Nothing due.</p>
        ) : (
          <ul className="mt-1 -mb-3 divide-y divide-line">
            {due.map((entry) => (
              <ProjectRow
                key={entry.id}
                href={`/projects/${entry.projectId}`}
                title={entry.title}
                note={entry.note}
                tint={entry.tint}
              >
                {entry.time}
              </ProjectRow>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
