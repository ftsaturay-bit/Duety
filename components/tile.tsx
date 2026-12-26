import type { ReactNode } from "react";

// The small square behind an icon.
export function Tile({ children, color = "bg-soft" }: { children: ReactNode; color?: string }) {
  return <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${color}`}>{children}</span>;
}
