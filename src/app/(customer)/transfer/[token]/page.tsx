import { nowMs } from "@/lib/clock";
import type { Metadata } from "next";
import Image from "next/image";
import { CalendarDays, Ticket } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { loadTransferByToken } from "@/lib/tickets/transfer";
import { formatEventDate } from "@/lib/format";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { AcceptTransfer } from "@/components/tickets/accept-transfer";

export const metadata: Metadata = { title: "Accept ticket", robots: { index: false } };

export default async function TransferPage({ params }: PageProps<"/transfer/[token]">) {
  const { token } = await params;
  const x = token.length >= 20 ? await loadTransferByToken(token) : null;
  const live = x && x.status === "pending" && x.expires_at.getTime() > nowMs();
  if (!x || !live) {
    return <div className="mx-auto max-w-md px-5 pt-16"><EmptyState icon={<Ticket className="size-6" />} title="This link has expired" body="The transfer was accepted, cancelled or timed out. Ask the sender to send it again." action={<LinkButton href="/">Discover events</LinkButton>} /></div>;
  }
  const s = await getSession();
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-10 pb-16">
      <h1 className="text-headline font-semibold">You&apos;ve been sent a ticket</h1>
      <div className="overflow-hidden rounded-card bg-surface">
        <div className="relative aspect-[2/1] bg-raised">{x.cover_image_url ? <Image src={x.cover_image_url} alt="" fill sizes="448px" className="object-cover" unoptimized={x.cover_image_url.endsWith(".svg")} /> : null}</div>
        <div className="flex flex-col gap-2 p-5">
          <p className="text-xl font-semibold">{x.title}</p>
          <p className="flex items-center gap-2 text-muted"><CalendarDays className="size-4" />{formatEventDate(x.starts_at, x.timezone)}</p>
          <p className="text-muted">1 × {x.type_name}</p>
        </div>
      </div>
      {s ? (
        s.email.toLowerCase() === x.to_email.toLowerCase() ? <AcceptTransfer token={token} />
          : <p className="text-sm text-muted">This ticket was sent to a different email address. Log in with the address it was sent to.</p>
      ) : <LinkButton size="lg" href={`/login?next=/transfer/${encodeURIComponent(token)}`}>Log in to accept</LinkButton>}
    </div>
  );
}
