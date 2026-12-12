import "server-only";
import type { Db } from "@/lib/db";

export interface NotifyInput {
  audience: "customer" | "organiser" | "admin";
  userId?: string | null;
  organiserId?: string | null;
  type: string;
  title: string;
  body?: string;
  link?: string;
  data?: Record<string, unknown>;
}

/** In-app notification. Email and push are sent separately and only with consent. */
export async function notify(db: Db, n: NotifyInput) {
  await db`
    insert into notifications (audience, user_id, organiser_id, type, title, body, link, data)
    values (${n.audience}, ${n.userId ?? null}, ${n.organiserId ?? null}, ${n.type}, ${n.title}, ${n.body ?? ""}, ${n.link ?? null}, ${db.json((n.data ?? {}) as never)})`;
}
