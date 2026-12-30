"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";

const Notice = createContext<(text: string) => void>(() => {});

// Says something at the bottom of the screen. For forms that disappear or move
// once they've worked, so they can't say it themselves.
export const useNotice = () => useContext(Notice);

export function NoticeArea({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState({ text: "" });

  useEffect(() => {
    if (!notice.text) return;
    const timer = setTimeout(() => setNotice({ text: "" }), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Next.js keeps the page hidden after leaving it, so an old notice is cleared.
  useLayoutEffect(() => () => setNotice({ text: "" }), []);

  return (
    <Notice value={(text) => setNotice({ text })}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-20 flex justify-center">
        {notice.text && (
          <p className="min-w-0 rounded-control bg-main px-5 py-3 text-sm font-medium break-words text-on-main">
            {notice.text}
          </p>
        )}
      </div>
    </Notice>
  );
}
