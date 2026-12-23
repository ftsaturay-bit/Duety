import { Suspense } from "react";
import Link from "next/link";
import { requireConfirmedProfile } from "@/lib/profile";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonText, card, heading } from "@/components/ui";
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
      <ProjectForm />
      <Link href="/" className={`${buttonText} mt-6 inline-block`}>
        Cancel
      </Link>
    </section>
  );
}
