import "server-only";
import webpush from "web-push";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";

let ready = false;
function init() {
  if (!env.push.configured) return false;
  if (!ready) { webpush.setVapidDetails(env.push.subject, env.push.publicKey, env.push.privateKey); ready = true; }
  return true;
}

export async function saveSubscription(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  await sql`
    insert into push_subscriptions (user_id, endpoint, p256dh, auth) values (${userId}, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`;
}

export async function removeSubscription(userId: string, endpoint: string) {
  await sql`delete from push_subscriptions where user_id = ${userId} and endpoint = ${endpoint}`;
}

/**
 * Deliver new customer notifications as web push. Runs from cron after the
 * notification rows are committed, so a rolled-back booking never pushes.
 * Payloads carry only a title, short body and a same-site link: no ticket codes.
 */
export async function flushPush(limit = 200) {
  if (!init()) {
    await sql`update notifications set pushed_at = now() where pushed_at is null and audience = 'customer' and created_at < now() - interval '1 day'`;
    return { sent: 0, configured: false };
  }
  const rows = await sql<{ id: string; user_id: string; title: string; body: string; link: string | null }[]>`
    update notifications set pushed_at = now()
    where id in (select id from notifications where pushed_at is null and audience = 'customer' and user_id is not null
                 and created_at > now() - interval '1 day' order by created_at limit ${limit} for update skip locked)
    returning id, user_id, title, body, link`;
  let sent = 0;
  for (const n of rows) {
    const subs = await sql<{ endpoint: string; p256dh: string; auth: string }[]>`select endpoint, p256dh, auth from push_subscriptions where user_id = ${n.user_id}`;
    const payload = JSON.stringify({ title: n.title, body: n.body.slice(0, 180), url: n.link && n.link.startsWith("/") ? n.link : "/notifications" });
    for (const s of subs) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 }); sent++; }
      catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sql`delete from push_subscriptions where endpoint = ${s.endpoint}`;
        else console.error("push failed", code);
      }
    }
  }
  return { sent, configured: true };
}
