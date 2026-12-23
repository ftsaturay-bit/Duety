"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonSmall } from "@/components/ui";

type Props = {
  projects: { id: string; name: string }[];
  children: ReactNode; // shown at the bottom
};

// Always open on wide screens. On phones, a menu button opens it.
export function Sidebar({ projects, children }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const link = (href: string, text: string, current: boolean) => (
    <Link
      href={href}
      onClick={() => setOpen(false)}
      aria-current={current ? "page" : undefined}
      className={`block rounded-xl px-3 py-2 text-sm break-words transition-colors duration-150 hover:bg-card ${
        current ? "bg-card font-medium" : ""
      }`}
    >
      {text}
    </Link>
  );

  return (
    <div className="border-b border-line p-4 md:w-60 md:shrink-0 md:border-r md:border-b-0">
      <div className="flex items-center justify-between px-3">
        <span className="font-semibold">Duety</span>
        <button
          type="button"
          className={`${buttonSmall} md:hidden`}
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen(!open)}
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <nav id="sidebar" aria-label="Main" className={`mt-4 space-y-1 md:block ${open ? "" : "hidden"}`}>
        {link("/", "Dashboard", pathname === "/")}
        <p className="px-3 pt-4 pb-1 text-xs text-muted">Projects</p>
        {projects.map((project) => (
          <div key={project.id}>
            {link(
              `/projects/${project.id}`,
              project.name,
              pathname.startsWith(`/projects/${project.id}`),
            )}
          </div>
        ))}
        {link("/projects/new", "+ New project", pathname === "/projects/new")}
        <div className="pt-4">{children}</div>
      </nav>
    </div>
  );
}
