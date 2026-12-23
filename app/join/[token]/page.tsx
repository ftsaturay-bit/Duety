import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { acceptInvite } from "@/app/actions";
import { approvalRule } from "@/lib/approval";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { CardSkeleton } from "@/components/card-skeleton";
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
        <Link href="/" className={`${buttonText} mt-6 inline-block`}>
          Go to your projects
        </Link>
      </section>
    );
  }
  if (invite.state === "accepted") redirect(`/projects/${invite.project_id}`);

  return (
    <section className={card} aria-labelledby="join-heading">
      <h1 id="join-heading" className={`${heading} break-words`}>
        Join {invite.project_name}
      </h1>
      <p className={`${hint} mt-2`}>
        {invite.leader_name} invited you. Read the rules before you accept.
      </p>

      <dl className="mt-6 space-y-3 text-sm">
        <div>
          <dt className="text-muted">Final deadline (Philippine time)</dt>
          <dd>{formatManila(invite.final_deadline)}</dd>
        </div>
        <div>
          <dt className="text-muted">Prof&apos;s email</dt>
          <dd className="break-all">{invite.prof_email}</dd>
        </div>
        <div>
          <dt className="text-muted">Approval rule</dt>
          <dd>{approvalRule(invite.approval_mode, invite.approval_count)}</dd>
        </div>
        <div>
          <dt className="text-muted">Activity record</dt>
          <dd>Duety records what members do in the project. Nobody can edit or delete the record.</dd>
        </div>
      </dl>

      <div className="mt-6">
        <ActionForm
          action={acceptInvite}
          button="Accept and join"
          pendingButton="Joining…"
          buttonClassName={buttonPrimary}
        >
          <input type="hidden" name="token" value={token} />
        </ActionForm>
      </div>
      <Link href="/" className={`${buttonText} mt-6 inline-block`}>
        Not now
      </Link>
    </section>
  );
}
