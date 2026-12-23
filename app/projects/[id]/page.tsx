import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { leaveProject, setJobTitle } from "@/app/actions";
import { approvalRule } from "@/lib/approval";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonSmall, buttonText, cardWide, heading, hint, input, page } from "@/components/ui";
import { InviteLink } from "./invite-link";

export const metadata = { title: "Project · Duety" };

type Member = {
  id: string;
  user_id: string;
  role: "leader" | "member";
  job_title: string | null;
  accepted_at: string | null;
  left_at: string | null;
  profiles: { name: string } | null;
};

export default function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <main className={page}>
      <Suspense fallback={<CardSkeleton />}>
        <ProjectCard params={params} />
      </Suspense>
    </main>
  );
}

async function ProjectCard({ params }: Pick<PageProps<"/projects/[id]">, "params">) {
  const { id } = await params;
  const profile = await requireConfirmedProfile(`/projects/${id}`);
  const supabase = await createClient();

  // The database returns nothing unless the person is an active member.
  const [{ data: project }, { data: memberRows }] = await Promise.all([
    supabase
      .from("projects")
      .select("name, final_deadline, prof_email, approval_mode, approval_count, invite_token")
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
      <section className={cardWide} aria-labelledby="missing-heading">
        <h1 id="missing-heading" className={heading}>
          Project not available
        </h1>
        <p className={`${hint} mt-2`}>
          It doesn&apos;t exist, or you&apos;re not a member. If someone invited you, open their invite link.
        </p>
        <Link href="/" className={`${buttonText} mt-6 inline-block`}>
          Back to your projects
        </Link>
      </section>
    );
  }

  if (!memberRows) {
    return (
      <section className={cardWide} aria-labelledby="error-heading">
        <h1 id="error-heading" className={heading}>
          Something went wrong
        </h1>
        <p className={`${hint} mt-2`}>We couldn&apos;t load this project. Please reload the page.</p>
      </section>
    );
  }

  const members = memberRows as unknown as Member[];
  const isLeader = members.some((m) => m.user_id === profile.id && m.role === "leader");

  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";

  return (
    <section className={cardWide} aria-labelledby="project-heading">
      <Link href="/" className={buttonText}>
        Your projects
      </Link>
      <h1 id="project-heading" className={`${heading} mt-3 break-words`}>
        {project.name}
      </h1>

      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="text-muted">Final deadline (Philippine time)</dt>
          <dd>{formatManila(project.final_deadline)}</dd>
        </div>
        <div>
          <dt className="text-muted">Prof&apos;s email</dt>
          <dd className="break-all">{project.prof_email}</dd>
        </div>
        <div>
          <dt className="text-muted">Approval rule</dt>
          <dd>{approvalRule(project.approval_mode, project.approval_count)}</dd>
        </div>
      </dl>

      <InviteLink url={`${protocol}://${host}/join/${project.invite_token}`} />

      <h2 className="mt-8 text-sm font-semibold">Members</h2>
      <ul className="mt-2 divide-y divide-line">
        {members.map((member) => {
          const name = member.profiles?.name ?? "Member";
          return (
            <li key={member.id} className="py-4 text-sm">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    {name}
                    {member.user_id === profile.id && <span className="font-normal text-muted"> (you)</span>}
                  </p>
                  {member.job_title && <p className="break-words text-muted">{member.job_title}</p>}
                </div>
                <Status member={member} />
              </div>
              {isLeader && !member.left_at && (
                <ActionForm
                  key={member.job_title}
                  action={setJobTitle}
                  button="Save"
                  pendingButton="Saving…"
                  buttonClassName={buttonSmall}
                  className="mt-3 flex gap-2"
                >
                  <input type="hidden" name="member_id" value={member.id} />
                  <input
                    name="job_title"
                    aria-label={`Job title for ${name}`}
                    placeholder="Job title"
                    defaultValue={member.job_title ?? ""}
                    maxLength={80}
                    className={input}
                  />
                </ActionForm>
              )}
            </li>
          );
        })}
      </ul>

      {!isLeader && (
        <div className="mt-6">
          <ActionForm
            action={leaveProject}
            button="Leave project"
            pendingButton="Leaving…"
            buttonClassName={buttonText}
            confirm="Leave this project? You can rejoin with the invite link."
          >
            <input type="hidden" name="project_id" value={id} />
          </ActionForm>
        </div>
      )}
    </section>
  );
}

function Status({ member }: { member: Member }) {
  if (member.left_at) return <span className="shrink-0 text-muted">Left</span>;
  if (!member.accepted_at) return <span className="shrink-0 text-muted">Hasn&apos;t accepted yet</span>;
  return <span className="shrink-0">{member.role === "leader" ? "Leader" : "Accepted"}</span>;
}
