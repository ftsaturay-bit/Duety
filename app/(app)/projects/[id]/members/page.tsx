import { headers } from "next/headers";
import { leaveProject, setJobTitle } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { buttonSmall, buttonText, input } from "@/components/ui";
import { InviteLink } from "../invite-link";
import { ProjectShell, type Member, type ProjectData } from "../project-shell";

export const metadata = { title: "Members · Duety" };

export default function MembersPage({ params }: PageProps<"/projects/[id]/members">) {
  return (
    <ProjectShell params={params} tab="/members">
      {(data) => <Members {...data} />}
    </ProjectShell>
  );
}

async function Members({ id, userId, isLeader, members, project }: ProjectData) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";

  return (
    <>
      <InviteLink url={`${protocol}://${host}/join/${project.invite_token}`} />
      <ul className="mt-4 divide-y divide-line">
        {members.map((member) => {
          const name = member.profiles?.name ?? "Member";
          return (
            <li key={member.id} className="py-4 text-sm">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium break-words">
                    {name}
                    {member.user_id === userId && <span className="font-normal text-muted"> (you)</span>}
                  </p>
                  {member.job_title && <p className="break-words text-muted">{member.job_title}</p>}
                </div>
                <Status member={member} />
              </div>
              {isLeader && !member.left_at && (
                <ActionForm
                  resetKey={member.job_title}
                  done="Job title saved."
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
    </>
  );
}

function Status({ member }: { member: Member }) {
  if (member.left_at) return <span className="shrink-0 text-muted">Left</span>;
  if (!member.accepted_at) return <span className="shrink-0 text-muted">Hasn&apos;t accepted yet</span>;
  return <span className="shrink-0">{member.role === "leader" ? "Leader" : "Accepted"}</span>;
}
