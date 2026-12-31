"use client";

import { useState, useTransition } from "react";
import { groupActivity, loadActivity } from "@/lib/activity";
import { createClient } from "@/lib/supabase/client";
import { ActivityDay } from "@/components/activity-day";
import { buttonSecondary, errorText } from "@/components/ui";

type Props = {
  projectId: string;
  userId: string;
  first: NonNullable<Awaited<ReturnType<typeof loadActivity>>>;
};

// The project's log, newest first. "Show more" adds older rows below.
export function Timeline({ projectId, userId, first }: Props) {
  const [{ rows, more, now }, setLoaded] = useState(first);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const showMore = () =>
    startTransition(async () => {
      const older = await loadActivity(createClient(), projectId, rows.at(-1));
      setFailed(!older);
      if (older) setLoaded({ ...older, rows: [...rows, ...older.rows] });
    });

  // Coming back to this page keeps the state but brings a newer first.now.
  return (
    <>
      <ul className="mt-2">
        {groupActivity(rows, userId, Math.max(now, first.now)).map((day) => (
          <ActivityDay key={day.day} {...day} userId={userId} />
        ))}
      </ul>
      {failed && (
        <p role="alert" className={`${errorText} mb-3`}>
          We couldn&apos;t load more. Please try again.
        </p>
      )}
      {more && (
        <button type="button" onClick={showMore} disabled={pending} className={buttonSecondary}>
          {pending ? "Loading…" : "Show more"}
        </button>
      )}
    </>
  );
}
