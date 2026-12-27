import { Suspense } from "react";
import Link from "next/link";
import { requireConfirmedProfile } from "@/lib/profile";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonText, card, heading } from "@/components/ui";
import { Fresh } from "@/components/fresh";
import { ProjectForm } from "./project-form";

export const metadata = { title: "New project · Duety" };

export default function NewProjectPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <NewProjectCard />
    </Suspense>
  );
}

async function NewProjectCard() {
  await requireConfirmedProfile("/projects/new");

  return (
    <section className={card} aria-labelledby="new-heading">
      <h1 id="new-heading" className={heading}>
        New project
      </h1>
      <Fresh>
        <ProjectForm />
      </Fresh>
      <Link href="/" className={`${buttonText} mt-3 -mb-3`}>
        Cancel
      </Link>
    </section>
  );
}
