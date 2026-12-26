import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { requireConfirmedProfile } from "@/lib/profile";
import { projectTabs } from "@/lib/project-tabs";
import { createClient } from "@/lib/supabase/server";
import { formatManila } from "@/lib/time";
import { CardSkeleton } from "@/components/card-skeleton";
import { cardWide, heading, hint } from "@/components/ui";

export type Member = {
  id: string;
  user_id: string;
  role: "leader" | "member";
  job_title: string | null;
  accepted_at: string | null;
  left_at: string | null;
  profiles: { name: string } | null;
};

export type ProjectData = {
  id: string;
  userId: string;
  isLeader: boolean;
  members: Member[];
  project: {
    name: string;
    final_deadline: string;
    prof_email: string;
    approval_mode: string;
    approval_count: number | null;
    invite_token: string;
    plan_confirmed_at: string | null;
  };
};

type Props = {
  params: Promise<{ id: string }>;
  tab: (typeof projectTabs)[number]["path"];
  children: (data: ProjectData) => ReactNode;
};

// Loads the project, then shows its name, the tabs (on phones) and the open tab.
export function ProjectShell(props: Props) {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <Shell {...props} />
    </Suspense>
  );
}

async function Shell({ params, tab, children }: Props) {
  const { id } = await params;
  const profile = await requireConfirmedProfile(`/projects/${id}${tab}`);
  const supabase = await createClient();

  // The database returns nothing unless the person is an active member.
  const [{ data: project }, { data: memberRows }] = await Promise.all([
    supabase
      .from("projects")
      .select(
        "name, final_deadline, prof_email, approval_mode, approval_count, invite_token, plan_confirmed_at",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("members")
      .select("id, user_id, role, job_title, accepted_at, left_at, profiles(name)")
      .eq("project_id", id)
      .order("created_at"),
  ]);

  if (!project) {
    return (
      <div className={cardWide}>
        <h1 className={heading}>Project not available</h1>
        <p className={`${hint} mt-2`}>
          It doesn&apos;t exist, or you&apos;re not a member. If someone invited you, open their invite link.
        </p>
      </div>
    );
  }
  if (!memberRows) return <LoadError />;

  const members = memberRows as unknown as Member[];
  const isLeader = members.some((m) => m.user_id === profile.id && m.role === "leader");

  return (
    // Each tab is made of its own panels.
    <div className="mx-auto max-w-5xl">
      <h1 className={`${heading} break-words`}>{project.name}</h1>
      <p className={`${hint} mt-1`}>Due {formatManila(project.final_deadline)}</p>
      {/* Wider screens show these in the sidebar instead. */}
      <nav aria-label="Project" className="mt-4 flex md:hidden gap-6 border-b border-line text-sm">
        {projectTabs.map(({ path, text }) => (
          <Link
            key={path}
            href={`/projects/${id}${path}`}
            aria-current={path === tab ? "page" : undefined}
            className={`-mb-px border-b-2 py-3 ${
              path === tab ? "border-ink font-medium" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {text}
          </Link>
        ))}
      </nav>
      {children({ id, userId: profile.id, isLeader, members, project })}
    </div>
  );
}

export function LoadError() {
  return (
    <div className={cardWide}>
      <h1 className={heading}>Something went wrong</h1>
      <p className={`${hint} mt-2`}>We couldn&apos;t load this project. Please reload the page.</p>
    </div>
  );
}
