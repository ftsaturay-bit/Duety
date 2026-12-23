import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/profile";
import { safeNext } from "@/lib/safe-next";
import { confirmAge, signOut } from "@/app/actions";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonPrimary, buttonText, card, errorText, heading, hint, page } from "@/components/ui";

export const metadata = { title: "Welcome · Duety" };

const errors: Record<string, string> = {
  age: "Please tick the box to continue.",
  save: "We couldn't save that. Please try again.",
};

export default function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  return (
    <main className={page}>
      <Suspense fallback={<CardSkeleton />}>
        <WelcomeCard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function WelcomeCard({ searchParams }: Pick<PageProps<"/welcome">, "searchParams">) {
  const profile = await requireProfile();
  const { error, next: nextParam } = await searchParams;
  const next = safeNext(typeof nextParam === "string" ? nextParam : null);
  if (profile.age_confirmed_at) redirect(next);

  const message = typeof error === "string" ? errors[error] : undefined;

  return (
    <section className={card} aria-labelledby="welcome-heading">
      <h1 id="welcome-heading" className={heading}>
        Welcome, {profile.name}
      </h1>
      <p className={`${hint} mt-2`}>Duety is for people aged 13 and older.</p>

      <form action={confirmAge} className="mt-6 space-y-6">
        <input type="hidden" name="next" value={next} />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="age"
            value="yes"
            required
            className="mt-0.5 size-4 shrink-0 accent-ink"
          />
          I confirm I am 13 or older.
        </label>
        <button type="submit" className={buttonPrimary}>
          Continue
        </button>
      </form>

      {message && (
        <p role="alert" className={`${errorText} mt-4`}>
          {message}
        </p>
      )}

      <form action={signOut} className="mt-6">
        <button type="submit" className={buttonText}>
          Sign out
        </button>
      </form>
    </section>
  );
}
