"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/auth/session";

export async function toggleSaved(eventId: string): Promise<{ saved: boolean } | { needsLogin: true }> {
  const id = z.string().uuid().parse(eventId);
  const s = await getSession();
  if (!s) return { needsLogin: true };
  const removed = await sql`delete from saved_events where user_id = ${s.userId} and event_id = ${id} returning 1`;
  if (removed.length) {
    revalidatePath("/saved");
    return { saved: false };
  }
  await sql`insert into saved_events (user_id, event_id) values (${s.userId}, ${id}) on conflict do nothing`;
  await sql`insert into analytics_events (kind, event_id, user_id) values ('save', ${id}, ${s.userId})`;
  revalidatePath("/saved");
  return { saved: true };
}
