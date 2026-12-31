import { Suspense } from "react";
import Link from "next/link";
import { describeNotice, groupNotices, loadNotices, whyOutdated, type Notice } from "@/lib/notices";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { DayHeading } from "@/components/activity-day";
import { MarkRead } from "@/components/bell";
import { CardSkeleton } from "@/components/card-skeleton";
import { CheckIcon, WaitingIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { errorText, heading, hint, panel } from "@/components/ui";

export const metadata = { title: "Notifications · Duety" };

export default function NotificationsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <Notifications />
    </Suspense>
  );
}

async function Notifications() {
  const profile = await requireConfirmedProfile("/notifications");
  const loaded = await loadNotices(await createClient());

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className={heading}>Notifications</h1>
      <div className={`${panel} mt-5`}>
        {!loaded ? (
          <p role="alert" className={errorText}>
            We couldn&apos;t load your notifications. Please reload the page.
          </p>
        ) : loaded.rows.length === 0 ? (
          <p className={hint}>Nothing yet. Warnings about your group&apos;s tasks show here.</p>
        ) : (
          <>
            <MarkRead newestId={loaded.rows[0].id} />
            <ul className="-mt-3 -mb-2">
              {groupNotices(loaded.rows, loaded.now).map(({ day, items }) => (
                <li key={day} className="pt-3">
                  <DayHeading as="h2">{day}</DayHeading>
                  <ul>
                    {items.map(({ row, time }) => (
                      <NoticeRow key={row.id} row={row} time={time} userId={profile.id} now={loaded.now} />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function NoticeRow({ row, time, userId, now }: { row: Notice; time: string; userId: string; now: number }) {
  const { title, detail, late } = describeNotice(row.kind, row.tasks, now);
  const outdated = whyOutdated(row.kind, row.tasks, userId, now);
  const unread = !row.read_at;
  const red = (late || row.kind === "at_risk") && !outdated;

  return (
    <li>
      <Link
        href={`/projects/${row.project_id}`}
        className={`-mx-2 flex gap-3 rounded-xl px-2 py-2.5 text-sm transition-colors duration-150 hover:bg-soft ${
          outdated ? "text-muted" : ""
        }`}
      >
        <Tile color={red ? "bg-danger-pale" : "bg-soft"}>
          {outdated ? (
            <CheckIcon className="text-muted" />
          ) : (
            <WaitingIcon className={red ? "text-danger" : undefined} />
          )}
        </Tile>
        <span className="min-w-0 flex-1 break-words">
          <span className={`block ${unread ? "font-semibold" : ""}`}>{title}</span>
          <span className="block">{outdated ?? detail}</span>
          <span className="block text-muted">
            {row.projects?.name}
            {row.kind === "nudge" && " · Only you can see this"}
          </span>
        </span>
        <span className="flex h-5 shrink-0 items-center gap-2 text-xs text-muted">
          {time}
          {/* Read rows keep the space, so the times line up. */}
          <span className={`size-2 rounded-full ${unread ? "bg-main" : ""}`} />
          {unread && <span className="sr-only">Unread</span>}
        </span>
      </Link>
    </li>
  );
}
