import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { env } from "@/lib/env";

/**
 * LOCAL DEVELOPMENT ONLY: a signed cookie session used when Supabase is not
 * configured and ALLOW_DEV_AUTH=true. env.devAuthEnabled is always false in production.
 */
export const DEV_COOKIE = "ev_dev_session";
const key = () => new TextEncoder().encode(`dev-session:${env.appSecret}`);

export async function signDevSession(userId: string, email: string) {
  return new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime("7d").sign(key());
}
export async function verifyDevSession(token: string | undefined) {
  if (!token || !env.devAuthEnabled) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return payload.sub ? { userId: payload.sub, email: String(payload.email) } : null;
  } catch {
    return null;
  }
}
