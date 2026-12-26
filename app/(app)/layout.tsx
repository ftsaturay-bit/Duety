import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { projectTints } from "@/lib/colors";
import { createClient } from "@/lib/supabase/server";
import { Sidebar } from "@/components/sidebar";
import { SignOutIcon } from "@/components/icons";
import { ThemeSwitch } from "@/components/theme-switch";

// The sidebar beside every signed-in page.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh md:flex">
      <Suspense fallback={<div className="h-19 bg-side md:h-auto md:w-60 md:shrink-0" />}>
        <AppSidebar />
      </Suspense>
      <main className="min-w-0 flex-1 px-4 pt-4 pb-10 md:p-8">{children}</main>
    </div>
  );
}

async function AppSidebar() {
  const supabase = await createClient();
  // The database returns only projects this person is an active member of.
  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, created_at")
    .order("final_deadline");

  const tints = projectTints(projects ?? []);

  return (
    <Sidebar
      projects={(projects ?? []).map(({ id, name }) => ({ id, name, color: tints.get(id)?.text }))}
    >
      <ThemeSwitch />
      <form action={signOut}>
        <button
          type="submit"
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors duration-150 hover:bg-soft"
        >
          <SignOutIcon />
          Sign out
        </button>
      </form>
    </Sidebar>
  );
}
