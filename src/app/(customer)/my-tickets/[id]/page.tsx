import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronRight, Clock, MapPin, Users } from "lucide-react";
import { sql } from "@/lib/db";
import { requireViewer } from "@/lib/auth/session";
import { ticketViewSelect, type TicketView } from "@/lib/tickets/access";
import { qrPayload, qrSvg } from "@/lib/tickets/qr";
import { pendingTransfer } from "@/lib/tickets/transfer";
import { formatEventRange, refundCopy } from "@/lib/format";
import { BackButton } from "@/components/events/back-button";
import { Badge } from "@/components/ui/card";
import { Notice } from "@/components/ui/states";
import { TicketActions } from "@/components/tickets/ticket-actions";
import { cancelTicketTransfer } from "@/app/actions/tickets";

export const metadata: Metadata = { title: "Your ticket", robots: { index: false } };

export default async function TicketPage({ params, searchParams }: PageProps<"/my-tickets/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requireViewer(`/my-tickets/${id}`);
  const [t] = await sql<(TicketView & { refund_policy: string; booking_user: string | null; booking_status: string })[]>`
    select x.*, e.refund_policy, b.user_id as booking_user, b.status as booking_status from (${ticketViewSelect} where t.id = ${id}) x
    join events e on e.id = x.event_id join bookings b on b.id = x.booking_id`;
  if (!t || !(t.owner_user_id === v.userId || t.holder_email.toLowerCase() === v.email.toLowerCase())) notFound();

  const siblings = await sql<{ id: string }[]>`select id from tickets where booking_id = ${t.booking_id} and (owner_user_id = ${v.userId} or holder_email = ${v.email}) and status in ('valid','checked_in') order by created_at`;
  const index = siblings.findIndex((s) => s.id === t.id);
  const svg = t.status === "valid" ? await qrSvg(qrPayload(t.id, t.qr_secret)) : null;
  const pending = await pendingTransfer(t.id);
  const ended = t.ends_at.getTime() < nowMs();
  const transferBlockedReason = !t.transfers_enabled ? "The organiser has turned off transfers for this event." : t.status !== "valid" ? "Only unused, valid tickets can be transferred." : ended ? "This event has ended." : pending ? `A transfer to ${pending.to_email} is already pending.` : null;
  const canRefund = t.booking_user === v.userId && ["confirmed", "partially_refunded"].includes(t.booking_status) && !ended && t.refund_policy !== "no_refunds";
  const action = sp.action === "wallet" || sp.action === "transfer" ? sp.action : null;
  const where = t.location_type === "online" ? "Online" : [t.location_name, t.city].filter(Boolean).join(", ");

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 px-5 pb-10">
      <header className="relative flex h-14 items-center justify-center">
        <div className="absolute left-0"><BackButton fallback="/my-tickets" /></div>
        <h1 className="text-lg font-semibold">Your ticket</h1>
      </header>

      <article className="overflow-hidden rounded-card bg-surface shadow-card">
        <div className="relative aspect-[2/1] bg-raised">
          {t.cover_image_url ? <Image src={t.cover_image_url} alt="" fill sizes="520px" className="object-cover" unoptimized={t.cover_image_url.endsWith(".svg")} priority /> : null}
        </div>
        <div className="flex flex-col gap-4 p-5">
          <h2 className="text-[22px] font-semibold tracking-tight">{t.title}</h2>
          <ul className="flex flex-col gap-2.5 text-[15px] text-fg/90">
            <li className="flex gap-3"><CalendarDays className="size-5 shrink-0" />{formatEventRange(t.starts_at, t.ends_at, t.timezone)}</li>
            <li className="flex gap-3"><MapPin className="size-5 shrink-0" /><span>{t.location_type === "online" && t.online_url ? <a className="text-accent underline" href={t.online_url} target="_blank" rel="noreferrer">Join online</a> : where}
              {t.private_location_note || t.meeting_point_note || t.address_line ? <span className="block text-sm text-muted">{t.private_location_note ?? t.meeting_point_note ?? t.address_line}</span> : null}</span></li>
            <li className="flex gap-3"><Users className="size-5 shrink-0" />1 × {t.type_name}{t.admits > 1 ? ` (admits ${t.admits})` : ""}{t.seat ? ` · ${t.seat}` : ""}</li>
          </ul>
          <div className="flex flex-col items-center gap-2 py-2">
            <div className="w-56 rounded-2xl bg-white p-3">
              {svg ? <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label="Ticket QR code" />
                : <div className="flex aspect-square items-center justify-center text-base font-semibold capitalize text-ink">{t.status.replace("_", " ")}</div>}
            </div>
            <p className="text-lg font-medium tracking-wide">{t.booking_reference}</p>
            <p className="text-sm text-muted">Code {t.code}{siblings.length > 1 ? ` · ${index + 1} of ${siblings.length}` : ""}</p>
            {t.status === "checked_in" ? <Badge tone="accent">Checked in</Badge> : t.status !== "valid" ? <Badge tone="danger" className="capitalize">{t.status.replace("_", " ")}</Badge> : null}
            {siblings.length > 1 ? (
              <nav className="flex gap-2 pt-1" aria-label="Other tickets in this booking">
                {siblings.map((s, i) => <Link key={s.id} href={`/my-tickets/${s.id}`} aria-label={`Ticket ${i + 1}`} aria-current={s.id === t.id ? "page" : undefined} className="size-2 rounded-full bg-line aria-[current=page]:bg-accent" />)}
              </nav>
            ) : null}
          </div>
          {pending ? (
            <Notice className="flex items-center justify-between gap-3">
              <span>Transfer to {pending.to_name} ({pending.to_email}) is waiting to be accepted.</span>
              <form action={cancelTicketTransfer}><input type="hidden" name="ticketId" value={t.id} /><button className="shrink-0 text-sm font-medium text-accent">Cancel</button></form>
            </Notice>
          ) : null}
          <TicketActions ticketId={t.id} bookingId={t.booking_id} canTransfer={!transferBlockedReason} transferBlockedReason={transferBlockedReason}
            canRefund={canRefund} refundPolicy={refundCopy[t.refund_policy] ?? ""} initial={action} />
        </div>
      </article>

      <div className="flex items-start gap-3 rounded-card bg-surface p-4 text-sm text-muted">
        <Clock className="mt-0.5 size-4 shrink-0" />
        <p>Show this QR code at the door. Turn your screen brightness up. Each code works once, and screenshots stop working if you transfer the ticket.</p>
      </div>
      <Link href={`/event/${t.slug}`} className="flex items-center justify-between rounded-card bg-surface p-4 font-medium hover:bg-raised">Event details<ChevronRight className="size-5 text-muted" /></Link>
    </div>
  );
}
