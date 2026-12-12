import { getSession } from "@/lib/auth/session";
import { exportAccount } from "@/lib/account";
import { rateLimit } from "@/lib/security/rate-limit";

/** GDPR data export for the signed-in user. */
export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Unauthorised", { status: 401 });
  if (!(await rateLimit(`export:${s.userId}`, 5, 3600))) return new Response("Too many requests", { status: 429 });
  const data = await exportAccount(s.userId);
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="evently-data-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "private, no-store" },
  });
}
