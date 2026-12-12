import { env } from "@/lib/env";

/**
 * Whether Google sign-in is switched on in Supabase Auth. Reads the project's public auth settings
 * (no secrets), cached for five minutes, so the button only shows when it will work.
 */
export async function googleSignInEnabled(): Promise<boolean> {
  if (!env.supabase.configured) return false;
  try {
    const res = await fetch(`${env.supabase.url}/auth/v1/settings`, { headers: { apikey: env.supabase.anonKey }, next: { revalidate: 300 } });
    if (!res.ok) return false;
    const s = (await res.json()) as { external?: Record<string, boolean> };
    return s.external?.google === true;
  } catch {
    return false;
  }
}
