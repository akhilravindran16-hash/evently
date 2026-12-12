import Image from "next/image";
import { CalendarDays, Globe, MapPin, Users } from "lucide-react";
import type { TicketView } from "@/lib/tickets/access";
import { qrPayload, qrSvg } from "@/lib/tickets/qr";
import { formatEventDate, formatTimeRange } from "@/lib/format";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/cn";

const statusTone: Record<string, { label: string; tone: "success" | "accent" | "danger" | "warning" | "neutral" }> = {
  valid: { label: "Valid", tone: "success" },
  checked_in: { label: "Checked in", tone: "accent" },
  refunded: { label: "Refunded", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "danger" },
  transferred: { label: "Transferred", tone: "neutral" },
  void: { label: "Void", tone: "danger" },
};

/** A ticket with its QR code. The QR is rendered server-side; the secret never reaches the client in another form. */
export async function TicketCard({ t, children }: { t: TicketView; children?: React.ReactNode }) {
  const live = t.status === "valid";
  const svg = live ? await qrSvg(qrPayload(t.id, t.qr_secret)) : null;
  const s = statusTone[t.status] ?? statusTone.valid;
  const where =
    t.location_type === "online" ? (t.online_url ? <a href={t.online_url} className="text-accent underline" target="_blank" rel="noreferrer">Join online</a> : "Online")
    : [t.location_name, t.address_line, t.city].filter(Boolean).join(", ");
  return (
    <article className="overflow-hidden rounded-card bg-surface shadow-card">
      <div className="relative h-36">
        {t.cover_image_url ? <Image src={t.cover_image_url} alt="" fill sizes="480px" className="object-cover" unoptimized={t.cover_image_url.endsWith(".svg")} /> : null}
        <div className="absolute inset-0 bg-gradient-to-t from-surface to-transparent" />
        <Badge tone={s.tone} className="absolute top-3 right-3 backdrop-blur-md">{s.label}</Badge>
      </div>
      <div className="flex flex-col gap-4 px-5 pb-5">
        <div>
          <h3 className="text-xl font-semibold tracking-tight">{t.title}</h3>
          <ul className="mt-3 flex flex-col gap-2 text-sm text-muted">
            <li className="flex gap-2"><CalendarDays className="size-4 shrink-0" />{formatEventDate(t.starts_at, t.timezone, { withTime: false })}, {formatTimeRange(t.starts_at, t.ends_at, t.timezone)}</li>
            <li className="flex gap-2">{t.location_type === "online" ? <Globe className="size-4 shrink-0" /> : <MapPin className="size-4 shrink-0" />}<span>{where}</span></li>
            {t.private_location_note || t.meeting_point_note ? <li className="pl-6 text-fg/80">{t.private_location_note ?? t.meeting_point_note}</li> : null}
            <li className="flex gap-2"><Users className="size-4 shrink-0" />{t.type_name}{t.admits > 1 ? ` · admits ${t.admits}` : ""}{t.seat ? ` · ${t.seat}` : ""}</li>
          </ul>
        </div>
        <div className={cn("relative mx-auto flex w-full max-w-60 flex-col items-center gap-2 rounded-2xl bg-white p-4", !live && "opacity-30")}>
          {svg ? <div className="w-full [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} aria-label={`QR code for ticket ${t.code}`} role="img" /> : <div className="flex aspect-square w-full items-center justify-center text-sm font-semibold text-ink">{s.label}</div>}
        </div>
        <div className="text-center">
          <p className="font-mono text-sm tracking-widest">{t.code}</p>
          <p className="text-xs text-faint">{t.holder_name} · {t.booking_reference}</p>
          {t.checked_in_at ? <p className="mt-1 text-xs text-accent">Checked in {formatEventDate(t.checked_in_at, t.timezone)}</p> : null}
        </div>
        {children}
      </div>
    </article>
  );
}
