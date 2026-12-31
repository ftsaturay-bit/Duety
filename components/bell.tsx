"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BellIcon } from "@/components/icons";

const readEvent = "notices-read";

// The number of unread notifications, beside "Duety". The sidebar stays loaded
// between pages, so it counts again on every page and when the tab comes back.
export function Bell({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let latest = 0;
    const load = async () => {
      if (document.hidden) return;
      const request = ++latest;
      const { count } = await createClient()
        .from("notices")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      // Keep the old number if this failed or a newer count has started.
      if (count !== null && request === latest) setUnread(count);
    };
    load();
    document.addEventListener("visibilitychange", load);
    window.addEventListener(readEvent, load);
    return () => {
      latest = -1;
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener(readEvent, load);
    };
  }, [pathname]);

  const current = pathname === "/notifications";
  return (
    <Link
      href="/notifications"
      onClick={onNavigate}
      aria-current={current ? "page" : undefined}
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      className={`relative grid size-11 shrink-0 place-items-center rounded-control transition-colors duration-150 ${
        current ? "bg-soft" : "hover:bg-soft"
      }`}
    >
      <BellIcon />
      {unread > 0 && (
        <span className="absolute top-1 right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-main px-1 text-[11px] leading-none font-semibold text-on-main">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

// Marks the list on screen as read, up to its newest one, once someone sees it.
// In the browser, because Next.js can load a page before it's opened.
export function MarkRead({ newestId }: { newestId: string }) {
  useEffect(() => {
    const mark = async () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", mark);
      await createClient().rpc("mark_notices_read", { p_newest_id: newestId });
      window.dispatchEvent(new Event(readEvent));
    };
    document.addEventListener("visibilitychange", mark);
    mark();
    return () => document.removeEventListener("visibilitychange", mark);
  }, [newestId]);
  return null;
}
