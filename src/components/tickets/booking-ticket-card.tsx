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
      <div className="relative flex aspect-[16/10] items-end bg-raised">
        {t0.cover_image_url ? <Image src={t0.cover_image_url} alt="" fill sizes="520px" className="object-cover" unoptimized={t0.cover_image_url.endsWith(".svg")} /> : null}
        <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/30 to-transparent" />
        <h2 className="relative max-w-[16ch] px-4 pb-1 text-[24px] leading-[1.08] font-bold tracking-tight">{t0.title}</h2>
      </div>
      <div className="flex flex-col gap-4 px-4 pt-2 pb-4">
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-1.5 text-[14px] text-fg/90 [&_svg]:size-[18px]">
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
              <div className={cn("relative w-44 rounded-xl bg-white p-2.5", !svg && "opacity-40")}>
                {svg ? <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label={`QR code for ticket ${i + 1}`} /> : <div className="flex aspect-square items-center justify-center text-sm font-semibold text-ink capitalize">{t.status.replace("_", " ")}</div>}
              </div>
              <p className="text-[14px] font-medium tracking-wide">{t.booking_reference}</p>
              <p className="text-xs text-muted">
                {tickets.length > 1 ? `${i + 1} of ${tickets.length}` : ""}{t.seat ? ` · ${t.seat}` : ""}
                {t.status !== "valid" ? <Badge tone={t.status === "checked_in" ? "accent" : "danger"} className="ml-2 capitalize">{t.status.replace("_", " ")}</Badge> : null}
              </p>
            </div>
          ))}
        </div>
        {actions ? (
          <div className="flex flex-col items-center gap-2">
            <Link href={`/my-tickets/${t0.id}?action=wallet`} className="flex h-11 w-full max-w-[260px] items-center justify-center gap-2 rounded-control border border-white/20 text-sm font-medium hover:bg-raised"><Wallet className="size-4" />Add to Wallet</Link>
            <Link href={`/my-tickets/${t0.id}${transferable ? "?action=transfer" : ""}`} className="flex h-9 items-center gap-1.5 text-[13px] text-muted hover:text-fg">{transferable ? <><Send className="size-3.5" />Transfer tickets</> : "Ticket details"}</Link>
          </div>
        ) : null}
      </div>
    </article>
  );
}
