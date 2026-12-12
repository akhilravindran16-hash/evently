import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/site/page-header";

export const metadata: Metadata = { title: "Help" };

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: "Where are my tickets?", a: <>Open <Link href="/my-tickets" className="text-accent underline">My Tickets</Link>. Each ticket has a QR code that is scanned at the door. We also email a copy when you book.</> },
  { q: "Can I get a refund?", a: <>Each event shows its refund policy on the event page and at checkout. If a refund is allowed, request it from the ticket in <Link href="/my-tickets" className="text-accent underline">My Tickets</Link>. Cancelled events are refunded automatically.</> },
  { q: "Can I give a ticket to a friend?", a: "Where the organiser allows transfers, open the ticket and choose Transfer tickets. Your friend gets an email to claim it." },
  { q: "What is the booking fee?", a: "A small fee is added to each paid ticket and shown before you pay. It covers secure payments, ticketing and support. Free events have no fee." },
  { q: "How do I sell tickets for my event?", a: <>Create a free organiser account on the <Link href="/organiser/register" className="text-accent underline">Organisers</Link> page, add your event and connect Stripe to get paid.</> },
];

export default function HelpPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pb-16 md:px-10">
      <PageHeader title="Help" subtitle="Answers to the questions we hear most." />
      <div className="flex flex-col divide-y divide-edge rounded-card border border-edge bg-surface">
        {FAQ.map((f) => (
          <details key={f.q} className="group px-5 py-4">
            <summary className="cursor-pointer list-none font-semibold">{f.q}</summary>
            <div className="mt-2 text-[15px] leading-relaxed text-fg/85">{f.a}</div>
          </details>
        ))}
      </div>
      <p className="text-sm text-muted">Still stuck? Contact the organiser from the event page, or reply to your booking email.</p>
    </div>
  );
}
