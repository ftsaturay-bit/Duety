import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/profile";
import { safeNext } from "@/lib/safe-next";
import { finishWelcome, signOut } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { CardSkeleton } from "@/components/card-skeleton";
import { buttonPrimary, buttonText, card, heading, hint, input, label, page } from "@/components/ui";

export const metadata = { title: "Welcome · Duety" };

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
  const { next: nextParam } = await searchParams;
  const next = safeNext(typeof nextParam === "string" ? nextParam : null);
  if (profile.age_confirmed_at) redirect(next);

  // Email sign-ups start with the part before the @ as their name. Ask for a real one.
  const startingName = profile.name === profile.email?.split("@")[0] ? "" : profile.name;

  return (
    <section className={card} aria-labelledby="welcome-heading">
      <h1 id="welcome-heading" className={heading}>
        Welcome to Duety
      </h1>
      <p className={`${hint} mt-2`}>Duety is for people aged 13 and older.</p>

      <ActionForm
        key={profile.id} // the next person on this device starts with an empty form
        action={finishWelcome}
        button="Continue"
        pendingButton="Saving…"
        buttonClassName={buttonPrimary}
        className="mt-6 space-y-6"
      >
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="name" className={label}>
            Your name
          </label>
          <input
            id="name"
            name="name"
            className={input}
            autoComplete="name"
            maxLength={80}
            required
            defaultValue={startingName}
            aria-describedby="name-hint"
          />
          <p id="name-hint" className={`${hint} mt-2`}>
            Your groupmates will see this.
          </p>
        </div>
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
      </ActionForm>

      <form action={signOut} className="mt-3 -mb-3">
        <button type="submit" className={buttonText}>
          Sign out
        </button>
      </form>
    </section>
  );
}
