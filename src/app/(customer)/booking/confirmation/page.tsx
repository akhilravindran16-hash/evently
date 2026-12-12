import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import { sql } from "@/lib/db";
import { loadBookingForViewer, ticketViewSelect, type TicketView } from "@/lib/tickets/access";
import { verifyAndFulfil } from "@/lib/payments/service";
import { TicketCard } from "@/components/tickets/ticket-card";
import { StatusPoller } from "@/components/tickets/status-poller";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { moneyExact } from "@/lib/format";

export const metadata: Metadata = { title: "Booking", robots: { index: false } };

export default async function ConfirmationPage({ searchParams }: PageProps<"/booking/confirmation">) {
  const sp = await searchParams;
  const ref = typeof sp.ref === "string" ? sp.ref : "";
  const access = ref ? await loadBookingForViewer(ref, { t: typeof sp.t === "string" ? sp.t : null, sig: typeof sp.sig === "string" ? sp.sig : null }) : null;
  if (!access?.booking) {
    return (
      <div className="mx-auto max-w-xl px-5 py-16">
        <EmptyState title="We couldn't open this booking" body="Use the link in your confirmation email, or log in with the email you booked with." action={<LinkButton href={`/login?next=${encodeURIComponent(`/booking/confirmation?ref=${ref}`)}`}>Log in</LinkButton>} />
      </div>
    );
  }
  let b = access.booking;

  // Server-side verification fallback in case the webhook hasn't arrived yet.
  if (b.status === "awaiting_payment") {
    const [p] = await sql<{ provider_payment_id: string }[]>`select provider_payment_id from payments where booking_id = ${b.id} order by created_at desc limit 1`;
    if (p) {
      try {
        await verifyAndFulfil(p.provider_payment_id);
      } catch (e) {
        console.error("verify on confirmation failed", e);
      }
      const [fresh] = await sql<{ status: string }[]>`select status from bookings where id = ${b.id}`;
      b = { ...b, status: fresh.status };
    }
  }

  const tickets = await sql<TicketView[]>`${ticketViewSelect} where t.booking_id = ${b.id} order by t.created_at`;
  const confirmed = ["confirmed", "partially_refunded"].includes(b.status);
  const failed = ["expired", "failed", "cancelled"].includes(b.status);

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-[calc(var(--safe-top)+24px)] pb-16 md:pt-12">
      <div className="flex flex-col items-center gap-3 text-center">
        {confirmed ? <CheckCircle2 className="size-14 text-accent" /> : failed ? <XCircle className="size-14 text-danger" /> : <Clock3 className="size-14 text-warning" />}
        <h1 className="text-headline font-bold">{confirmed ? "You're going!" : failed ? "Booking not completed" : b.status === "refunded" ? "Booking refunded" : "Confirming your payment…"}</h1>
        <p className="text-muted">
          {confirmed ? `Booking ${b.reference} is confirmed. We've emailed your tickets to ${b.email}.`
            : failed ? "Your payment didn't go through and no money was taken. Your tickets have been released."
            : b.status === "refunded" ? `Booking ${b.reference} has been refunded.`
            : "We're waiting for your bank to confirm. This usually takes a few seconds."}
        </p>
        {confirmed && b.total_cents > 0 ? <p className="text-sm text-faint">Paid {moneyExact(b.total_cents, b.currency)}</p> : null}
      </div>
      {!confirmed && !failed && b.status === "awaiting_payment" ? <StatusPoller /> : null}
      {confirmed ? (
        <div className="flex flex-col gap-4">
          {tickets.map((t) => <TicketCard key={t.id} t={t} />)}
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        {confirmed && access.via === "owner" ? <LinkButton href="/my-tickets" size="lg">Go to my tickets</LinkButton> : null}
        {confirmed && access.via === "guest" ? (
          <div className="rounded-card bg-surface p-5 text-center">
            <p className="font-semibold">Keep your tickets in one place</p>
            <p className="mt-1 text-sm text-muted">Create an account with {b.email} and these tickets appear automatically.</p>
            <LinkButton href={`/login?mode=signup&email=${encodeURIComponent(b.email)}&next=/my-tickets`} variant="secondary" className="mt-4">Create account</LinkButton>
          </div>
        ) : null}
        {failed ? <LinkButton href="/" size="lg">Back to events</LinkButton> : null}
        <Link href="/" className="text-center text-sm text-muted">Discover more events</Link>
      </div>
    </div>
  );
}
