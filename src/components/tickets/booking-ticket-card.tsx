import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Globe, MapPin, Send, Users, Wallet } from "lucide-react";
import type { TicketView } from "@/lib/tickets/access";
import { qrPayload, qrSvg } from "@/lib/tickets/qr";
import { formatEventRange } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/** One card per booking, as in the collage: image, details, swipeable QR codes, reference, wallet and transfer. */
export async function BookingTicketCard({ tickets, actions = true }: { tickets: TicketView[]; actions?: boolean }) {
  const t0 = tickets[0];
  const counts = new Map<string, number>();
  tickets.forEach((t) => counts.set(t.type_name, (counts.get(t.type_name) ?? 0) + 1));
  const summary = [...counts.entries()].map(([n, c]) => `${c} × ${n}`).join(", ");
  const qrs = await Promise.all(tickets.map(async (t) => ({ t, svg: t.status === "valid" ? await qrSvg(qrPayload(t.id, t.qr_secret)) : null })));
  const where =
    t0.location_type === "online" ? "Online" : [t0.location_name, t0.city].filter(Boolean).join(", ");
  const transferable = t0.transfers_enabled && tickets.some((t) => t.status === "valid");
  return (
    <article className="overflow-hidden rounded-card bg-surface shadow-card">
      <div className="relative aspect-[2/1] bg-raised">
        {t0.cover_image_url ? <Image src={t0.cover_image_url} alt="" fill sizes="520px" className="object-cover" unoptimized={t0.cover_image_url.endsWith(".svg")} /> : null}
      </div>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-3">
          <h2 className="text-[22px] font-semibold tracking-tight">{t0.title}</h2>
          <ul className="flex flex-col gap-2.5 text-[15px] text-fg/90">
            <li className="flex gap-3"><CalendarDays className="size-5 shrink-0" />{formatEventRange(t0.starts_at, t0.ends_at, t0.timezone)}</li>
            <li className="flex gap-3">{t0.location_type === "online" ? <Globe className="size-5 shrink-0" /> : <MapPin className="size-5 shrink-0" />}
              <span>{t0.location_type === "online" && t0.online_url ? <a className="text-accent underline" href={t0.online_url} target="_blank" rel="noreferrer">Join online</a> : where}
                {t0.private_location_note || t0.meeting_point_note || t0.address_line ? <span className="block text-sm text-muted">{t0.private_location_note ?? t0.meeting_point_note ?? t0.address_line}</span> : null}</span></li>
            <li className="flex gap-3"><Users className="size-5 shrink-0" />{summary}</li>
          </ul>
        </div>
        <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 scrollbar-none">
          {qrs.map(({ t, svg }, i) => (
            <div key={t.id} className="flex w-full shrink-0 snap-center flex-col items-center gap-2">
              <div className={cn("relative w-48 rounded-2xl bg-white p-3", !svg && "opacity-40")}>
                {svg ? <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label={`QR code for ticket ${i + 1}`} /> : <div className="flex aspect-square items-center justify-center text-sm font-semibold text-ink capitalize">{t.status.replace("_", " ")}</div>}
              </div>
              <p className="font-medium tracking-wide">{t.booking_reference}</p>
              <p className="text-xs text-muted">
                {tickets.length > 1 ? `Ticket ${i + 1} of ${tickets.length} · ` : ""}{t.holder_name}{t.seat ? ` · ${t.seat}` : ""}
                {t.status !== "valid" ? <Badge tone={t.status === "checked_in" ? "accent" : "danger"} className="ml-2 capitalize">{t.status.replace("_", " ")}</Badge> : null}
              </p>
            </div>
          ))}
        </div>
        {actions ? (
          <div className="grid grid-cols-2 gap-3">
            <Link href={`/my-tickets/${t0.id}?action=wallet`} className="flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 text-sm font-medium hover:bg-raised"><Wallet className="size-4" />Add to Wallet</Link>
            {transferable ? (
              <Link href={`/my-tickets/${t0.id}?action=transfer`} className="flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 text-sm font-medium hover:bg-raised"><Send className="size-4" />Transfer</Link>
            ) : (
              <Link href={`/my-tickets/${t0.id}`} className="flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 text-sm font-medium hover:bg-raised">Details</Link>
            )}
          </div>
        ) : null}
      </div>
    </article>
  );
}
