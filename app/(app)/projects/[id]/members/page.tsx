import { headers } from "next/headers";
import { leaveProject, setJobTitle } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { buttonSmall, buttonText, input, label, panel, sectionHeading } from "@/components/ui";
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
    <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="min-w-0">
        <section className={panel} aria-labelledby="members-heading">
          <h2 id="members-heading" className={sectionHeading}>
            Members
          </h2>
          <ul className="mt-1 -mb-3 divide-y divide-line">
            {members.map((member) => (
              <li key={member.id} className="text-sm">
                {isLeader && !member.left_at ? (
                  <EditableRow member={member} isMe={member.user_id === userId} />
                ) : (
                  <div className={row}>
                    <Person member={member} isMe={member.user_id === userId} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
        {!isLeader && (
          <div className="mt-2 pl-5">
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
      </div>
      <InviteLink url={`${protocol}://${host}/join/${project.invite_token}`} />
    </div>
  );
}

const row = "flex items-center gap-3 py-3";

type RowProps = { member: Member; isMe: boolean };

// The leader opens a person's row to change their job title.
function EditableRow({ member, isMe }: RowProps) {
  return (
    <details className="group/row">
      <summary
        className={`${row} group/title cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        <Person member={member} isMe={isMe} />
        <span
          aria-hidden="true"
          className="text-lg leading-none text-muted transition-transform duration-150 group-open/row:rotate-90"
        >
          ›
        </span>
      </summary>
      <div className="pt-1 pb-5 sm:pl-12">
        <ActionForm
          resetKey={member.job_title}
          done="Job title saved."
          action={setJobTitle}
          button="Save"
          pendingButton="Saving…"
          buttonClassName={buttonSmall}
          className="flex items-end gap-2"
        >
          <input type="hidden" name="member_id" value={member.id} />
          <label className="min-w-0 flex-1">
            <span className={label}>Job title</span>
            <input
              name="job_title"
              aria-label={`Job title for ${nameOf(member)}`}
              defaultValue={member.job_title ?? ""}
              maxLength={80}
              className={input}
            />
          </label>
        </ActionForm>
      </div>
    </details>
  );
}

const nameOf = (member: Member) => member.profiles?.name ?? "Member";

function Person({ member, isMe }: RowProps) {
  const status = member.left_at
    ? "Left"
    : !member.accepted_at
      ? "Hasn't accepted yet"
      : member.role === "leader"
        ? "Leader"
        : null;

  return (
    <>
      <Avatar id={member.user_id} name={nameOf(member)} isMe={isMe} />
      <span className="min-w-0 flex-1">
        <span className="block break-words">
          <span className="font-semibold group-hover/title:underline">{nameOf(member)}</span>
          {isMe && <span className="text-muted"> (you)</span>}
        </span>
        {member.job_title && <span className="block break-words text-muted">{member.job_title}</span>}
      </span>
      {status && <span className="shrink-0 text-muted">{status}</span>}
    </>
  );
}
