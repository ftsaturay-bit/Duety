import { Suspense } from "react";
import Link from "next/link";
import { requireConfirmedProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { formatManila } from "@/lib/time";
import { signOut } from "@/app/actions";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonPrimary, buttonText, card, errorText, heading, hint, page } from "@/components/ui";

export default function Home() {
  return (
    <main className={page}>
      <Suspense fallback={<CardSkeleton />}>
        <HomeCard />
      </Suspense>
    </main>
  );
}

async function HomeCard() {
  const profile = await requireConfirmedProfile("/");
  const supabase = await createClient();
  // The database returns only projects this person is an active member of.
  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, final_deadline")
    .order("final_deadline");

  return (
    <section className={card} aria-labelledby="home-heading">
      <h1 id="home-heading" className={heading}>
        Your projects
      </h1>

      {!projects ? (
        <p role="alert" className={`${errorText} mt-2`}>
          We couldn&apos;t load your projects. Please reload the page.
        </p>
      ) : projects.length === 0 ? (
        <p className={`${hint} mt-2`}>
          No projects yet. Create one, or open an invite link from your leader.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {projects.map((project) => (
            <li key={project.id}>
              <Link href={`/projects/${project.id}`} className="block py-3 text-sm hover:underline">
                <span className="block font-medium break-words">{project.name}</span>
                <span className="text-muted">Due {formatManila(project.final_deadline)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link href="/projects/new" className={`${buttonPrimary} mt-6`}>
        New project
      </Link>

      <p className={`${hint} mt-6 break-words`}>
        Signed in as <span className="font-medium text-ink">{profile.name}</span> ({profile.email})
      </p>
      <form action={signOut} className="mt-2">
        <button type="submit" className={buttonText}>
          Sign out
        </button>
      </form>
    </section>
  );
}
