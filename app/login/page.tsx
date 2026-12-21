import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { CardSkeleton } from "@/components/card-skeleton";
import { page } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Duety" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className={page}>
      <Suspense fallback={<CardSkeleton />}>
        <LoginCard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginCard({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = safeNext(typeof params.next === "string" ? params.next : null);

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims) redirect(next);

  return <LoginForm next={next} linkFailed={params.error === "signin"} />;
}
