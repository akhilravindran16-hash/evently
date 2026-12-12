import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { qrPayload, qrPng } from "@/lib/tickets/qr";

/** PNG of the ticket QR for the signed-in holder. Never cached: the secret rotates on transfer. */
export async function GET(_req: Request, ctx: RouteContext<"/api/tickets/[id]/qr">) {
  const { id } = await ctx.params;
  const s = await getSession();
  if (!s || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const [t] = await sql<{ qr_secret: string; reference: string }[]>`
    select t.qr_secret, b.reference from tickets t join bookings b on b.id = t.booking_id
    where t.id = ${id} and t.status = 'valid' and (t.owner_user_id = ${s.userId} or t.holder_email = ${s.email})`;
  if (!t) return new Response("Not found", { status: 404 });
  const png = await qrPng(qrPayload(id, t.qr_secret));
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "content-disposition": `attachment; filename="${t.reference}.png"`, "cache-control": "private, no-store" } });
}
