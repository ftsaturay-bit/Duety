import Link from "next/link";
import { projectTabs } from "@/lib/project-tabs";

// Sizes in px. The trunk starts under the middle of the project's icon.
const row = 36;
const trunk = 22;
const end = 38;
const curve = 8;

const middle = (i: number) => i * row + row / 2;
const branch = (i: number) => `V ${middle(i) - curve} a ${curve} ${curve} 0 0 0 ${curve} ${curve} H ${end}`;
const length = (i: number) => middle(i) - curve + (Math.PI * curve) / 2 + (end - trunk - curve);

type Props = { href: string; pathname: string; color?: string; onNavigate: () => void };

// The open project's pages, with a line in its color running to the current one.
// The look is based on React Bits' BranchedMenu.
export function ProjectBranches({ href, pathname, color = "text-sage", onNavigate }: Props) {
  return (
    <div className="relative transition-opacity duration-150 starting:opacity-0">
      <svg
        className={`pointer-events-none absolute inset-0 ${color}`}
        width={end + 1}
        height={projectTabs.length * row}
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {projectTabs.map(({ path }, i) => (
          <path key={path} d={`M ${trunk} 0 ${branch(i)}`} className="stroke-[#c3cfbf]" />
        ))}
        {projectTabs.map(({ path }, i) => (
          <path
            key={path}
            d={`M ${trunk} 0 ${branch(i)}`}
            stroke="currentColor"
            strokeDasharray={length(i)}
            strokeDashoffset={pathname === href + path ? 0 : length(i)}
            // A hidden line would still show a dot at its start.
            className={`transition-[stroke-dashoffset,opacity] duration-300 ease-out ${
              pathname === href + path ? "" : "opacity-0"
            }`}
          />
        ))}
      </svg>
      <ul className="font-normal">
        {projectTabs.map(({ path, text }) => {
          const current = pathname === href + path;
          return (
            <li key={path} className="pl-10">
              <Link
                href={href + path}
                onClick={onNavigate}
                aria-current={current ? "page" : undefined}
                className={`flex h-9 items-center rounded-xl px-3 text-sm transition-colors duration-150 ${
                  current ? "bg-sage-pale font-semibold" : "text-muted hover:bg-canvas hover:text-ink"
                }`}
              >
                {text}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
