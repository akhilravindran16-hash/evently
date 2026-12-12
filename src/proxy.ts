import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Runs before matching requests:
 *  - refreshes the Supabase session cookie so Server Components see a valid session
 *  - optimistic redirect to /login for private areas (real authorisation happens server-side on every page)
 *  - remembers UTM campaign parameters for channel reporting
 */
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let signedIn = Boolean(req.cookies.get("ev_dev_session"));
  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  }
  const p = req.nextUrl.pathname;
  const isPrivate = /^\/(my-tickets|saved|profile|settings|organiser|admin)(\/|$)/.test(p) && !p.startsWith("/organiser/register");
  if (isPrivate && !signedIn) {
    const login = new URL("/login", req.url);
    login.searchParams.set("next", p + req.nextUrl.search);
    return NextResponse.redirect(login);
  }
  const utm = ["utm_source", "utm_medium", "utm_campaign"].map((k) => req.nextUrl.searchParams.get(k)).filter(Boolean);
  if (utm.length) res.cookies.set("ev_utm", utm.join("|").slice(0, 200), { maxAge: 60 * 60 * 24 * 30, sameSite: "lax", path: "/" });
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/webhooks|demo/|icons/|sw.js|manifest.webmanifest|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|avif)$).*)"],
};
