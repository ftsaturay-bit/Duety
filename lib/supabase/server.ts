import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";

// Supabase client for Server Components, Server Actions and Route Handlers.
// Create a new one per request; do not share it between requests.
export async function createClient() {
  // Supabase checks session expiry with the current time, so everything
  // after this point must run at request time, not while prerendering.
  await io();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server Components can't set cookies. Safe to ignore once
            // a proxy/middleware refreshes the session.
          }
        },
      },
    },
  );
}
