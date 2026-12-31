import { loadActivity } from "@/lib/activity";
import { createClient } from "@/lib/supabase/server";
import { ActivityIcon } from "@/components/icons";
import { Tile } from "@/components/tile";
import { errorText, panel, sectionHeading } from "@/components/ui";
import { ProjectShell, type ProjectData } from "../project-shell";
import { Timeline } from "./timeline";

export const metadata = { title: "Activity · Duety" };

export default function ActivityPage({ params }: PageProps<"/projects/[id]/activity">) {
  return (
    <ProjectShell params={params} tab="/activity">
      {(data) => <ActivityTab {...data} />}
    </ProjectShell>
  );
}

async function ActivityTab({ id, userId }: ProjectData) {
  const supabase = await createClient();
  // Nothing approves work on its own when its 24 hours end, so do it before loading.
  await supabase.rpc("check_waiting_work", { p_project_id: id });
  const first = await loadActivity(supabase, id);

  return (
    <section className={`${panel} mt-5 max-w-2xl`} aria-labelledby="activity-heading">
      <div className="flex items-center gap-3">
        <Tile>
          <ActivityIcon />
        </Tile>
        <h2 id="activity-heading" className={sectionHeading}>
          Activity
        </h2>
      </div>
      {first ? (
        // Starts over when something new happened, so the pages never leave a gap.
        <Timeline key={first.rows[0]?.id} projectId={id} userId={userId} first={first} />
      ) : (
        <p role="alert" className={`${errorText} mt-3`}>
          We couldn&apos;t load the activity. Please reload the page.
        </p>
      )}
    </section>
  );
}
