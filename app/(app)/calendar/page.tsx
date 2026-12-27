import { Suspense } from "react";
import { projectTints } from "@/lib/colors";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManilaTime, utcToManila } from "@/lib/time";
import { CardSkeleton } from "@/components/card-skeleton";
import { Fresh } from "@/components/fresh";
import { cardWide, errorText, heading } from "@/components/ui";
import { Month, type Entry } from "./month";

export const metadata = { title: "Calendar · Duety" };

export default function CalendarPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <Calendar />
    </Suspense>
  );
}

async function Calendar() {
  const profile = await requireConfirmedProfile("/calendar");
  const supabase = await createClient();
  const [{ data: projects }, { data: tasks }, { data: memberRows }] = await Promise.all([
    supabase.from("projects").select("id, name, created_at, final_deadline"),
    supabase
      .from("tasks")
      .select("id, project_id, title, current_owner, deadline, status")
      .neq("status", "removed")
      .order("deadline"),
    supabase.from("members").select("user_id, profiles(name)"),
  ]);

  if (!projects || !tasks || !memberRows) {
    return (
      <div className={cardWide}>
        <h1 className={heading}>Calendar</h1>
        <p role="alert" className={`${errorText} mt-2`}>
          We couldn&apos;t load your calendar. Please reload the page.
        </p>
      </div>
    );
  }

  const now = new Date();
  const members = memberRows as unknown as { user_id: string; profiles: { name: string } | null }[];
  const names = new Map(members.map((member) => [member.user_id, member.profiles?.name ?? "Member"]));
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));
  const tints = projectTints(projects);

  const when = (deadline: string) => ({
    date: utcToManila(deadline).slice(0, 10),
    time: formatManilaTime(deadline),
  });
  const entries: Entry[] = [
    ...tasks.map((task) => {
      const isMine = task.current_owner === profile.id;
      const owner = task.current_owner ? (names.get(task.current_owner) ?? "Member") : "Open to pick";
      return {
        id: task.id,
        projectId: task.project_id,
        title: task.title,
        note: `${projectNames.get(task.project_id)}, ${isMine ? "you" : owner}`,
        isMine,
        tint: tints.get(task.project_id),
        ...when(task.deadline),
      };
    }),
    ...projects.map((project) => ({
      id: project.id,
      projectId: project.id,
      title: project.name,
      note: "Final deadline",
      isMine: true, // it matters to everyone in the project
      tint: tints.get(project.id),
      ...when(project.final_deadline),
    })),
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className={heading}>Calendar</h1>
      <Fresh>
        <Month entries={entries} today={utcToManila(now.toISOString()).slice(0, 10)} />
      </Fresh>
    </div>
  );
}
