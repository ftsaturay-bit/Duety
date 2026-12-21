import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/profile";
import { signOut } from "@/app/actions";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonSecondary, card, heading, hint, page } from "@/components/ui";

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
  const profile = await requireProfile();
  if (!profile.age_confirmed_at) redirect("/welcome");

  return (
    <section className={card} aria-labelledby="home-heading">
      <h1 id="home-heading" className={heading}>
        Duety
      </h1>
      <p className={`${hint} mt-2`}>
        Signed in as <span className="font-medium text-ink">{profile.name}</span> ({profile.email})
      </p>
      <form action={signOut} className="mt-6">
        <button type="submit" className={buttonSecondary}>
          Sign out
        </button>
      </form>
    </section>
  );
}
