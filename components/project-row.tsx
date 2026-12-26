import type { ReactNode } from "react";
import Link from "next/link";
import type { Tint } from "@/lib/colors";
import type { Urgency } from "@/lib/estimate";
import { formatManilaShort } from "@/lib/time";
import { ProjectIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { TimeNote } from "@/components/time-note";

type Props = { href: string; title: string; note: string; tint?: Tint; children?: ReactNode };

// A list row in its project's color that opens the project.
export function ProjectRow({ href, title, note, tint, children }: Props) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-3 text-sm hover:underline">
        <Tile color={tint?.tile}>
          <ProjectIcon className={tint?.text} />
        </Tile>
        <span className="flex min-w-0 flex-1 flex-col xl:flex-row xl:items-center xl:justify-between xl:gap-4">
          <span className="min-w-0">
            <span className="block font-semibold break-words">{title}</span>
            <span className="block break-words text-muted">{note}</span>
          </span>
          {children && <span className="shrink-0 text-muted xl:text-right">{children}</span>}
        </span>
      </Link>
    </li>
  );
}

type DueProps = { deadline: string; overdue: boolean; urgency: Urgency; now: number };

// When a person's own task is due, and whether to start.
export function DueNote({ deadline, overdue, urgency, now }: DueProps) {
  return (
    <>
      <span className={`block ${overdue ? "text-danger" : ""}`}>
        {overdue ? "Was due" : "Due"} {formatManilaShort(deadline, now)}
      </span>
      <TimeNote urgency={urgency} overdue={overdue} />
    </>
  );
}
