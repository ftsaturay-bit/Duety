"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { describeHours, startNote, urgency } from "@/lib/estimate";
import { formatManilaClock, formatManilaShort, timeLeft } from "@/lib/time";
import Counter from "@/components/counter";
import { panelShape } from "@/components/ui";

// The current time, starting from the server's and updated every `every` ms.
function useNow(start: number, every: number) {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

export function Clock({ start }: { start: number }) {
  return <>{formatManilaClock(useNow(start, 30_000))}</>;
}

type Props = {
  start: number;
  projectColor?: string;
  task: {
    title: string;
    project: string;
    project_id: string;
    deadline: string;
    agreed_hours: number;
  };
};


const digitTile = {
  background: "var(--color-card)",
  border: "1px solid var(--color-line)",
  borderRadius: "0.25em",
  paddingInline: "0.22em",
};

// The time left until a task's deadline, on rolling digits.
export function Countdown({ start, projectColor, task }: Props) {
  const now = useNow(start, 1000);
  const left = timeLeft(task.deadline, now);
  const state = urgency(task.deadline, task.agreed_hours, now);
  const tone = {
    calm: { card: "border-line bg-side", text: "" },
    soon: { card: "border-gold/40 bg-gold-pale", text: "text-gold-ink" },
    late: { card: "border-danger/20 bg-danger-pale", text: "text-danger" },
  }[state];

  return (
    <section aria-label="Next deadline" className={`${panelShape} ${tone.card} @container order-2`}>
      {/* The timer sits beside the text when there's room, and below it when there isn't. */}
      <div className="flex flex-wrap items-center gap-5">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm text-muted">Next deadline</p>
          <h2 className="font-serif text-2xl leading-tight font-medium break-words">
            <Link href={`/projects/${task.project_id}`} className="hover:underline">
              {task.title}
            </Link>
          </h2>
          <p className={`text-sm break-words ${projectColor}`}>{task.project}</p>
          <p className="mt-2 text-sm">Due {formatManilaShort(task.deadline, now)}</p>
          <p className="text-sm">Takes about {describeHours(task.agreed_hours)}</p>
          {state !== "calm" && (
            <p className={`mt-1 text-sm font-semibold ${tone.text}`}>
              {startNote[state]}
            </p>
          )}
        </div>

        {/* Sized by the card's width (cqw), so all the digits fit on a small phone. */}
        <div
          role="timer"
          className={`flex font-semibold ${
            left.days > 99 ? "text-[min(2.25rem,7.4cqw)]" : "text-[min(2.25rem,8.2cqw)]"
          }`}
        >
          {Object.entries(left).map(([unit, value], i) => (
            <Fragment key={unit}>
              {i > 0 && (
                <span aria-hidden="true" className="w-[0.55em] text-center leading-[calc(1em+18px)] text-muted">
                  :
                </span>
              )}
              <span className="flex flex-col items-center">
                <Counter
                  value={value}
                  minDigits={2}
                  direction="down"
                  duration={0.5}
                  bounce={0}
                  fade={0}
                  gap={3}
                  padding={16}
                  fontSize="inherit"
                  digitStyle={digitTile}
                />
                <span className="mt-1.5 text-xs font-normal text-muted capitalize">{unit}</span>
              </span>
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}
