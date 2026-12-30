import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { acceptInvite } from "@/app/actions";
import { approvalRule } from "@/lib/approval";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/avatar";
import { CardSkeleton } from "@/components/card-skeleton";
import { ActivityIcon, CalendarIcon, MailIcon, TasksIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { buttonPrimary, buttonText, card, heading, hint, page } from "@/components/ui";

export const metadata = { title: "Join a project · Duety" };

export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <main className={page}>
      <Suspense fallback={<CardSkeleton />}>
        <JoinCard params={params} />
      </Suspense>
    </main>
  );
}

async function JoinCard({ params }: Pick<PageProps<"/join/[token]">, "params">) {
  const { token } = await params;
  await requireConfirmedProfile(`/join/${token}`);

  // Opening the invite also lists the person as "hasn't accepted yet".
  const supabase = await createClient();
  const { data: invite, error } = await supabase.rpc("open_invite", { p_token: token }).single<{
    project_id: string;
    project_name: string;
    leader_name: string;
    final_deadline: string;
    prof_email: string;
    approval_mode: string;
    approval_count: number | null;
    state: "pending" | "accepted";
  }>();

  if (!invite) {
    const unknown = error?.message === "invite_not_found";
    return (
      <section className={card} aria-labelledby="join-heading">
        <h1 id="join-heading" className={heading}>
          {unknown ? "Invite not found" : "Something went wrong"}
        </h1>
        <p className={`${hint} mt-2`}>
          {unknown
            ? "Check that you have the full link, or ask your leader to send it again."
            : "We couldn't open this invite. Please reload the page."}
        </p>
        <Link href="/" className={`${buttonText} mt-3 -mb-3`}>
          Go to your projects
        </Link>
      </section>
    );
  }
  if (invite.state === "accepted") redirect(`/projects/${invite.project_id}`);

  return (
    <section className={card} aria-labelledby="join-heading">
      <div className="flex items-center gap-3">
        {/* The invite doesn't include the leader's id, so their name picks the color. */}
        <Avatar id={invite.leader_name} name={invite.leader_name} isMe={false} />
        <p className="min-w-0 text-sm break-words">
          <span className="font-semibold">{invite.leader_name}</span> invited you
        </p>
      </div>
      <h1 id="join-heading" className={`${heading} mt-3 break-words`}>
        Join {invite.project_name}
      </h1>

      <div className="mt-5 flex items-center gap-3 rounded-control bg-teal-pale p-4 text-sm">
        <CalendarIcon className="text-teal" />
        <div>
          <p className="text-xs text-teal">Final deadline</p>
          <p className="font-semibold">{formatManila(invite.final_deadline)}</p>
          <p className="text-xs text-teal">Philippine time</p>
        </div>
      </div>

      <h2 className="mt-5 text-sm font-semibold">Read the rules before you accept</h2>
      <ul className="mt-1 divide-y divide-line text-sm">
        <Rule icon={<TasksIcon />} title="Approval rule">
          {approvalRule(invite.approval_mode, invite.approval_count)}
        </Rule>
        <Rule icon={<ActivityIcon />} title="Activity record">
          Duety records what members do in the project. Nobody can edit or delete the record.
        </Rule>
        <Rule icon={<MailIcon />} title="Prof&apos;s email">
          <span className="break-all">{invite.prof_email}</span>
        </Rule>
      </ul>

      <div className="mt-3">
        <ActionForm
          action={acceptInvite}
          button="Accept and join"
          pendingButton="Joining…"
          buttonClassName={buttonPrimary}
        >
          <input type="hidden" name="token" value={token} />
        </ActionForm>
      </div>
      <Link href="/" className={`${buttonText} mt-3 -mb-3 w-full justify-center`}>
        Not now
      </Link>
    </section>
  );
}

function Rule({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 py-3">
      <Tile>{icon}</Tile>
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <p className="text-muted">{children}</p>
      </div>
    </li>
  );
}
