import { updateProjectSettings } from "@/app/actions";
import { approvalRule } from "@/lib/approval";
import { formatManila, utcToManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { ApprovalFields } from "@/components/approval-fields";
import { buttonSmall, hint, input, label } from "@/components/ui";
import { ProjectShell, type ProjectData } from "../project-shell";

export const metadata = { title: "Settings · Duety" };

export default function SettingsPage({ params }: PageProps<"/projects/[id]/settings">) {
  return (
    <ProjectShell params={params} tab="/settings">
      {(data) => (data.isLeader ? <SettingsForm {...data} /> : <Details {...data} />)}
    </ProjectShell>
  );
}

function Details({ project }: ProjectData) {
  return (
    <>
      <dl className="mt-6 space-y-3 text-sm">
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
      <p className={`${hint} mt-6`}>Only the leader can change these.</p>
    </>
  );
}

function SettingsForm({ id, project }: ProjectData) {
  return (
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
      className="mt-6 space-y-5"
    >
      <input type="hidden" name="project_id" value={id} />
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
      <label className="block">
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
      <fieldset>
        <ApprovalFields mode={project.approval_mode} count={project.approval_count} />
      </fieldset>
      <p className={hint}>Changes are recorded in the project&apos;s activity record.</p>
    </ActionForm>
  );
}
