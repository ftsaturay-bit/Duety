import { confirmPlan } from "@/app/actions";
import { formatManila } from "@/lib/time";
import { ActionForm } from "@/components/action-form";
import { buttonSmall, hint, sectionHeading } from "@/components/ui";

type PlanProps = {
  projectId: string;
  confirmedAt: string | null;
  confirmed: number;
  needed: number;
  mine: boolean;
};

export function Plan({ projectId, confirmedAt, confirmed, needed, mine }: PlanProps) {
  return (
    <section className="mt-8" aria-labelledby="plan-heading">
      <h2 id="plan-heading" className={sectionHeading}>
        Plan
      </h2>
      <p className="mt-2 text-sm">
        {confirmedAt
          ? `Confirmed by the group on ${formatManila(confirmedAt)}.`
          : `${confirmed} of the ${needed} confirmations needed.${mine ? " You confirmed." : ""}`}
      </p>
      <p className={`${hint} mt-1`}>
        Adding or removing a task, or changing its owner, hours or deadline, means everyone confirms again.
      </p>
      {!confirmedAt && !mine && (
        <div className="mt-3">
          <ActionForm
            action={confirmPlan}
            button="Confirm plan"
            pendingButton="Confirming…"
            buttonClassName={buttonSmall}
          >
            <input type="hidden" name="project_id" value={projectId} />
          </ActionForm>
        </div>
      )}
    </section>
  );
}
