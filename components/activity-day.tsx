import type { ReactNode } from "react";
import type { groupActivity } from "@/lib/activity";
import { personTint } from "@/lib/colors";
import { ActivityIcon } from "@/components/icons";

type Props = ReturnType<typeof groupActivity>[number] & { userId: string };

// The day in the middle of a divider.
export function DayHeading({ as: Heading = "h3", children }: { as?: "h2" | "h3"; children: ReactNode }) {
  return (
    <Heading className="mb-3 flex items-center gap-3 text-xs font-medium text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
      <span className="inline-block first-letter:uppercase">{children}</span>
    </Heading>
  );
}

// One day on the activity timeline, on Today and on a project's Activity tab.
export function ActivityDay({ day, items, userId }: Props) {
  return (
    <li className="border-0 pt-3">
      <DayHeading>{day}</DayHeading>
      <ul>
        {items.map(({ row, text, count, time }) => (
          <li key={row.id} className="group/row flex gap-3 text-sm">
            {/* The line down to the next person that day. */}
            <div aria-hidden="true" className="flex flex-col items-center">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-full font-semibold ${
                  !row.actor_id || row.actor_id === userId
                    ? "bg-soft text-ink"
                    : personTint(row.actor_id).tile
                }`}
              >
                {row.profiles ? row.profiles.name.slice(0, 1).toUpperCase() : <ActivityIcon />}
              </span>
              <span className="my-1 w-px flex-1 bg-line group-last/row:hidden" />
            </div>
            {/* Without a project name, most rows are one line: center it on the initial. */}
            <div className={`min-w-0 flex-1 ${row.projects ? "pb-4" : "pt-2 pb-6"}`}>
              <p className="break-words">
                {text}
                {count > 1 && <span className="font-semibold"> {count} times</span>}
              </p>
              {row.projects && <p className="break-words text-muted">{row.projects.name}</p>}
            </div>
            <p className={`shrink-0 text-xs leading-5 text-muted ${row.projects ? "" : "pt-2"}`}>{time}</p>
          </li>
        ))}
      </ul>
    </li>
  );
}
