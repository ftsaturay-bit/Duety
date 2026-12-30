"use client";

import { Fragment, type ReactNode } from "react";
import { useRouter } from "next/navigation";

// Next.js keeps a page you left, with what you typed or chose. This starts it
// over when it's opened from a link. The browser's Back button still brings it back.
export function Fresh({ children }: { children: ReactNode }) {
  return <Fragment key={useRouter().bfcacheId}>{children}</Fragment>;
}
