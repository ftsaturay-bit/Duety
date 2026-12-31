"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "@/components/bell";
import { AddIcon, CalendarIcon, ProjectIcon, TasksIcon, TodayIcon } from "@/components/icons";
import { ProjectBranches } from "@/components/project-branches";
import { buttonSmall } from "@/components/ui";

type Props = {
  projects: { id: string; name: string; color?: string }[];
  children: ReactNode; // shown under Account
};

const group = "px-3 pt-4 pb-1 text-xs text-muted";

// Always open on wide screens, where it stays in place while the page scrolls and
// scrolls by itself if it is too tall. On phones, a menu button opens it.
export function Sidebar({ projects, children }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const link = (href: string, icon: ReactNode, text: string, current: boolean) => (
    <Link
      href={href}
      onClick={() => setOpen(false)}
      aria-current={current ? "page" : undefined}
      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-150 ${
        current ? "bg-soft font-semibold" : "hover:bg-soft"
      }`}
    >
      {icon}
      <span className="min-w-0 break-words">{text}</span>
    </Link>
  );

  return (
    <div className="border-b border-line bg-side p-4 md:sticky md:top-0 md:h-dvh md:w-60 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0 md:[scrollbar-color:var(--color-field)_transparent] md:[scrollbar-width:thin]">
      <div className="flex items-center gap-2 pl-3">
        <span className="mr-auto font-serif text-2xl font-semibold">Duety</span>
        <Bell onNavigate={() => setOpen(false)} />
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
        <p className={group}>You</p>
        {link("/", <TodayIcon />, "Today", pathname === "/")}
        {link("/my-tasks", <TasksIcon />, "My tasks", pathname === "/my-tasks")}
        {link("/calendar", <CalendarIcon />, "Calendar", pathname === "/calendar")}
        <p className={group}>Projects</p>
        {projects.map((project) => {
          const href = `/projects/${project.id}`;
          const isOpen = pathname.startsWith(href);
          return (
            <div key={project.id} className={isOpen ? "font-semibold" : ""}>
              {link(href, <ProjectIcon className={project.color} />, project.name, false)}
              {isOpen && (
                <ProjectBranches
                  href={href}
                  pathname={pathname}
                  color={project.color}
                  onNavigate={() => setOpen(false)}
                />
              )}
            </div>
          );
        })}
        {link("/projects/new", <AddIcon />, "New project", pathname === "/projects/new")}
        <p className={group}>Account</p>
        {children}
      </nav>
    </div>
  );
}
