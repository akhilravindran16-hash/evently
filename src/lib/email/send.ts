import "server-only";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * Every email is written to email_outbox first, then delivered through Resend.
 * Without RESEND_API_KEY the row is kept with status 'not_configured' so
 * nothing pretends to have been sent; a retry job can deliver it later.
 */
export async function sendEmail(m: { to: string; subject: string; html: string; text: string; template: string; bookingId?: string | null }) {
  const [row] = await sql<{ id: string }[]>`
    insert into email_outbox (to_email, template, subject, html, text_body, related_booking_id, status)
    values (${m.to}, ${m.template}, ${m.subject}, ${m.html}, ${m.text}, ${m.bookingId ?? null}, ${env.email.configured ? "queued" : "not_configured"})
    returning id`;
  if (!env.email.configured) return { id: row.id, status: "not_configured" as const };
  return deliver(row.id);
}

export async function deliver(outboxId: string) {
  const [m] = await sql<{ id: string; to_email: string; subject: string; html: string; text_body: string | null }[]>`
    update email_outbox set attempts = attempts + 1 where id = ${outboxId} and status in ('queued', 'failed', 'not_configured') returning id, to_email, subject, html, text_body`;
  if (!m) return { id: outboxId, status: "skipped" as const };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.email.resendApiKey}`, "Content-Type": "application/json", "Idempotency-Key": `outbox-${m.id}` },
      body: JSON.stringify({ from: env.email.from, to: [m.to_email], subject: m.subject, html: m.html, text: m.text_body ?? undefined }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(body.message ?? `HTTP ${res.status}`);
    await sql`update email_outbox set status = 'sent', provider_message_id = ${body.id ?? null}, sent_at = now(), error = null where id = ${m.id}`;
    return { id: m.id, status: "sent" as const };
  } catch (e) {
    await sql`update email_outbox set status = 'failed', error = ${String((e as Error).message).slice(0, 500)} where id = ${m.id}`;
    return { id: m.id, status: "failed" as const };
  }
}

/** Retry queued/failed emails (cron). */
export async function flushOutbox(limit = 50) {
  if (!env.email.configured) return 0;
  const rows = await sql<{ id: string }[]>`select id from email_outbox where status in ('queued', 'failed', 'not_configured') and attempts < 5 order by created_at limit ${limit}`;
  for (const r of rows) await deliver(r.id);
  return rows.length;
}
