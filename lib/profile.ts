import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// The signed-in person's profile. Sends signed-out visitors to /login.
export async function requireProfile() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, name, email, age_confirmed_at")
    .eq("id", data.claims.sub)
    .single();
  if (!profile) redirect("/login?error=signin");

  return profile;
}

// Same, but new people confirm their age first, then come back to `path`.
export async function requireConfirmedProfile(path: string) {
  const profile = await requireProfile();
  if (!profile.age_confirmed_at) redirect(`/welcome?next=${encodeURIComponent(path)}`);
  return profile;
}
