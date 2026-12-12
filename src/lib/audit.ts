import "server-only";
import type { Db } from "@/lib/db";

export async function audit(
  db: Db,
  entry: { actorId: string | null; actorRole?: string; action: string; entityType: string; entityId?: string | null; before?: unknown; after?: unknown; ipHash?: string | null },
) {
  await db`
    insert into audit_logs (actor_id, actor_role, action, entity_type, entity_id, before, after, ip_hash)
    values (${entry.actorId}, ${entry.actorRole ?? null}, ${entry.action}, ${entry.entityType}, ${entry.entityId ?? null},
            ${entry.before === undefined ? null : db.json(entry.before as never)}, ${entry.after === undefined ? null : db.json(entry.after as never)}, ${entry.ipHash ?? null})`;
}
