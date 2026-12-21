"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function confirmAge(formData: FormData) {
  if (formData.get("age") !== "yes") redirect("/welcome?error=age");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");

  const { error } = await supabase
    .from("profiles")
    .update({ age_confirmed_at: new Date().toISOString() })
    .eq("id", data.claims.sub);
  if (error) redirect("/welcome?error=save");

  redirect("/");
}
