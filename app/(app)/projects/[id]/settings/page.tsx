import { updateProjectSettings } from "@/app/actions";
import { approvalRule } from "@/lib/approval";
import { formatManila, utcToManila } from "@/lib/time";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { ApprovalFields } from "@/components/approval-fields";
import { CalendarIcon, TasksIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { buttonSmall, hint, input, label, panel, sectionHeading } from "@/components/ui";
import { ProjectShell, type ProjectData } from "../project-shell";

export const metadata = { title: "Settings · Duety" };

export default function SettingsPage({ params }: PageProps<"/projects/[id]/settings">) {
  return (
    <ProjectShell params={params} tab="/settings">
      {(data) => (data.isLeader ? <SettingsForm {...data} /> : <Details {...data} />)}
    </ProjectShell>
  );
}

const cards = "grid gap-4 lg:grid-cols-2";

function CardHeading({ id, icon, children }: { id: string; icon: ReactNode; children: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <Tile>{icon}</Tile>
      <h2 id={id} className={sectionHeading}>
        {children}
      </h2>
    </div>
  );
}

const detailsHeading = (
  <CardHeading id="details-heading" icon={<CalendarIcon />}>
    Project details
  </CardHeading>
);
const approvalHeading = (
  <CardHeading id="approval-heading" icon={<TasksIcon />}>
    Who approves finished work?
  </CardHeading>
);

function Details({ project }: ProjectData) {
  return (
    <div className="mt-5">
      <div className={cards}>
        <section className={panel} aria-labelledby="details-heading">
          {detailsHeading}
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-muted">Final deadline (Philippine time)</dt>
              <dd>{formatManila(project.final_deadline)}</dd>
            </div>
            <div>
              <dt className="text-muted">Prof&apos;s email</dt>
              <dd className="break-all">{project.prof_email}</dd>
            </div>
          </dl>
        </section>
        <section className={panel} aria-labelledby="approval-heading">
          {approvalHeading}
          <p className="text-sm">{approvalRule(project.approval_mode, project.approval_count)}</p>
        </section>
      </div>
      <p className={`${hint} mt-4`}>Only the leader can change these.</p>
    </div>
  );
}

function SettingsForm({ id, project }: ProjectData) {
  return (
    <div className="mt-5">
      <ActionForm
        resetKey={[
          project.final_deadline,
          project.prof_email,
          project.approval_mode,
          project.approval_count,
        ].join("|")}
        action={updateProjectSettings}
        button="Save settings"
        done="Settings saved."
        pendingButton="Saving…"
        buttonClassName={buttonSmall}
      >
        <input type="hidden" name="project_id" value={id} />
        <div className={`${cards} mb-4`}>
          <section className={panel} aria-labelledby="details-heading">
            {detailsHeading}
            <label className="block">
              <span className={label}>
                Final deadline <span className="font-normal text-muted">(Philippine time)</span>
              </span>
              <input
                name="final_deadline"
                type="datetime-local"
                defaultValue={utcToManila(project.final_deadline)}
                className={input}
                required
              />
            </label>
            <label className="mt-4 block">
              <span className={label}>Prof&apos;s email</span>
              <input
                name="prof_email"
                type="email"
                defaultValue={project.prof_email}
                maxLength={254}
                autoComplete="off"
                className={input}
                required
              />
            </label>
          </section>
          <fieldset className={panel} aria-labelledby="approval-heading">
            {approvalHeading}
            <ApprovalFields mode={project.approval_mode} count={project.approval_count} />
          </fieldset>
        </div>
      </ActionForm>
    </div>
  );
}
