"use client";

import { useState } from "react";
import type { Tint } from "@/lib/colors";
import type { Urgency } from "@/lib/estimate";
import { DueNote, ProjectRow } from "@/components/project-row";
import { hint, panel } from "@/components/ui";

type Task = {
  id: string;
  project_id: string;
  project: string;
  title: string;
  deadline: string;
  overdue: boolean;
  urgency: Urgency;
  tint?: Tint;
};

// Dates have no time zone of their own, so they are read and shown as UTC.
const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("en-PH", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

// The next 7 days, starting today. Choosing a day opens its tasks below, choosing it again closes them.
export function Week({ days, now }: { days: { date: string; tasks: Task[] }[]; now: number }) {
  const [selected, setSelected] = useState<string | null>(null);
  const open = days.find((day) => day.date === selected);

  return (
    <section className={`${panel} order-1`} aria-label="Your next 7 days">
      <div className="-m-3 grid grid-cols-7">
        {days.map(({ date, tasks }, i) => (
          <button
            key={date}
            type="button"
            aria-pressed={date === selected}
            aria-current={i === 0 ? "date" : undefined}
            aria-label={`${fullDay.format(new Date(date))}${tasks.length > 0 ? `, ${tasks.length} due` : ""}`}
            onClick={() => setSelected(date === selected ? null : date)}
            className={`cursor-pointer rounded-2xl py-2 text-center transition-colors duration-150 ${
              i === 0
                ? "bg-main text-on-main hover:bg-main/75 aria-pressed:ring-2 aria-pressed:ring-main aria-pressed:ring-offset-2 aria-pressed:ring-offset-card"
                : "hover:bg-soft aria-pressed:bg-soft aria-pressed:ring-1 aria-pressed:ring-main"
            }`}
          >
            <span className={`block text-xs ${i === 0 ? "" : "text-muted"}`}>{weekday.format(new Date(date))}</span>
            <span className="block font-semibold">{Number(date.slice(8))}</span>
            <span className="flex h-2 items-center justify-center gap-1">
              {tasks.slice(0, 3).map((task) => (
                <span key={task.id} className={`size-2 rounded-full ${i === 0 ? "bg-on-main" : task.tint?.dot}`} />
              ))}
            </span>
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {open && (
          <div key={open.date} className="mt-7 transition-opacity duration-150 starting:opacity-0">
            <h2 className="text-sm font-semibold">
              {open === days[0] ? "Today" : fullDay.format(new Date(open.date))}
            </h2>
            {open.tasks.length === 0 ? (
              <p className={`${hint} mt-1`}>Nothing due.</p>
            ) : (
              <ul className="mt-1 -mb-3 divide-y divide-line">
                {open.tasks.map((task) => (
                  <ProjectRow
                    key={task.id}
                    href={`/projects/${task.project_id}`}
                    title={task.title}
                    note={task.project}
                    tint={task.tint}
                  >
                    <DueNote {...task} now={now} />
                  </ProjectRow>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
