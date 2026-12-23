import { Suspense } from "react";
import { signOut } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { Sidebar } from "@/components/sidebar";
import { buttonText } from "@/components/ui";

// The sidebar beside every signed-in page.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh md:flex">
      <Suspense fallback={<div className="h-14 md:h-auto md:w-60 md:shrink-0" />}>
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
    .select("id, name")
    .order("final_deadline");

  return (
    <Sidebar projects={projects ?? []}>
      <form action={signOut}>
        <button type="submit" className={`${buttonText} px-3 py-2`}>
          Sign out
        </button>
      </form>
    </Sidebar>
  );
}
