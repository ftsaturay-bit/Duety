"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatManilaClock, formatManilaShort, timeLeft } from "@/lib/time";
import { panelShape } from "@/components/ui";

// The current time, starting from the server's and updated twice a minute.
function useNow(start: number) {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function Clock({ start }: { start: number }) {
  return <>{formatManilaClock(useNow(start))}</>;
}

type Props = {
  start: number;
  projectColor?: string;
  task: {
    title: string;
    project: string;
    project_id: string;
    created_at: string;
    deadline: string;
    startBy: string;
  };
};

const day = 24 * 60 * 60 * 1000;
const radius = 52;
const around = 2 * Math.PI * radius;

// The time left until a task's deadline. The ring starts full when the task is
// added and empties by the deadline.
export function Countdown({ start, projectColor, task }: Props) {
  const now = useNow(start);
  const deadline = Date.parse(task.deadline);
  const left = Math.min(1, Math.max(0, (deadline - now) / (deadline - Date.parse(task.created_at))));
  const untilStart = Date.parse(task.startBy) - now;
  const late = untilStart < 0;
  const tone = late
    ? { card: "border-danger/20 bg-danger-pale", ring: "stroke-danger", text: "text-danger" }
    : untilStart < day
      ? { card: "border-gold/40 bg-gold-pale", ring: "stroke-gold", text: "text-gold-ink" }
      : { card: "border-sage/20 bg-sage-pale", ring: "stroke-sage", text: "text-sage" };
  const [amount, ...rest] = timeLeft(task.deadline, now).split(" ");

  return (
    <section
      aria-label="Next deadline"
      className={`${panelShape} ${tone.card} order-2 flex items-center gap-5`}
    >
      <div className="relative size-28 shrink-0 sm:size-32">
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" fill="none" strokeWidth="9" aria-hidden="true">
          <circle cx="60" cy="60" r={radius} className="stroke-card" />
          <circle
            cx="60"
            cy="60"
            r={radius}
            className={tone.ring}
            strokeLinecap="round"
            strokeDasharray={`${left * around} ${around}`}
          />
        </svg>
        <p className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-semibold">{amount} </span>
          <span className="text-sm text-muted">{rest.join(" ")}</span>
        </p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted">Next deadline</p>
        <h2 className="font-serif text-3xl leading-tight font-medium break-words">
          <Link href={`/projects/${task.project_id}`} className="hover:underline">
            {task.title}
          </Link>
        </h2>
        <p className={`text-sm break-words ${projectColor}`}>{task.project}</p>
        <p className="mt-2 text-sm">Due {formatManilaShort(task.deadline, now)}</p>
        <p className={`text-sm font-semibold ${tone.text}`}>
          {late ? "Should have started by" : "Start by"} {formatManilaShort(task.startBy, now)}
        </p>
      </div>
    </section>
  );
}
