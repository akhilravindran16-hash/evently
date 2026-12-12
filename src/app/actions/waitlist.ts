"use server";
import { z } from "zod";
import { headers } from "next/headers";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/crypto";

const schema = z.object({ eventId: z.string().uuid(), email: z.string().email().max(254), name: z.string().max(120).optional() });

export async function joinWaitlist(_: unknown, form: FormData): Promise<{ ok: boolean; message: string }> {
  const parsed = schema.safeParse({ eventId: form.get("eventId"), email: String(form.get("email") ?? "").trim().toLowerCase(), name: form.get("name") || undefined });
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  const ip = hashIp((await headers()).get("x-forwarded-for")?.split(",")[0]);
  if (!(await rateLimit(`waitlist:${ip}`, 10, 3600))) return { ok: false, message: "Too many attempts. Try again later." };
  const s = await getSession();
  const [ev] = await sql`select 1 from events where id = ${parsed.data.eventId} and status = 'published' and waitlist_enabled`;
  if (!ev) return { ok: false, message: "This event doesn't have a waitlist." };
  await sql`insert into waitlists (event_id, user_id, email, name) values (${parsed.data.eventId}, ${s?.userId ?? null}, ${parsed.data.email}, ${parsed.data.name ?? null})
            on conflict (event_id, email) do update set status = 'waiting'`;
  return { ok: true, message: "You're on the waitlist. We'll email you if tickets become available." };
}
