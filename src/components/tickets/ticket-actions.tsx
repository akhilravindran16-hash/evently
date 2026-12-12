"use client";
import { useActionState, useState } from "react";
import { CalendarPlus, Download, RotateCcw, Send, Wallet } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { requestBookingRefund, transferTicket, type ActionResult } from "@/app/actions/tickets";

const outline = "flex h-11 items-center justify-center gap-2 rounded-full border border-white/15 text-sm font-medium hover:bg-raised disabled:opacity-40";

export function TicketActions({ ticketId, bookingId, canTransfer, transferBlockedReason, canRefund, refundPolicy, initial }: {
  ticketId: string; bookingId: string; canTransfer: boolean; transferBlockedReason: string | null; canRefund: boolean; refundPolicy: string; initial: "wallet" | "transfer" | null;
}) {
  const [open, setOpen] = useState<"wallet" | "transfer" | "refund" | null>(initial);
  const [tState, tAction, tPending] = useActionState<ActionResult, FormData>(transferTicket, null);
  const [rState, rAction, rPending] = useActionState<ActionResult, FormData>(requestBookingRefund, null);
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={outline} onClick={() => setOpen("wallet")}><Wallet className="size-4" />Add to Wallet</button>
        <button type="button" className={outline} onClick={() => setOpen("transfer")}><Send className="size-4" />Transfer</button>
        <a className={outline} href={`/api/tickets/${ticketId}/calendar`}><CalendarPlus className="size-4" />Add to calendar</a>
        {canRefund ? <button type="button" className={outline} onClick={() => setOpen("refund")}><RotateCcw className="size-4" />Request refund</button>
          : <a className={outline} href={`/api/tickets/${ticketId}/qr`} download><Download className="size-4" />Save QR</a>}
      </div>

      <Sheet open={open === "wallet"} onClose={() => setOpen(null)} title="Add to Wallet">
        <div className="flex flex-col gap-4 pb-4 text-sm text-muted">
          <p>Apple Wallet and Google Wallet passes aren&apos;t switched on for TIVIO.ie yet. They need signing certificates from Apple and an issuer account from Google.</p>
          <p>Your ticket works offline from this page, or save the QR code to your photos and show it at the door.</p>
          <a className={outline + " text-fg"} href={`/api/tickets/${ticketId}/qr`} download><Download className="size-4" />Save QR code</a>
        </div>
      </Sheet>

      <Sheet open={open === "transfer"} onClose={() => setOpen(null)} title="Transfer ticket">
        {!canTransfer ? <Notice className="mb-4">{transferBlockedReason}</Notice> : tState?.ok ? <Notice tone="success" className="mb-4">{tState.message}</Notice> : (
          <form action={tAction} className="flex flex-col gap-4 pb-4">
            <p className="text-sm text-muted">Send this ticket to a friend. Once they accept, it moves to their account with a new QR code and your copy stops working.</p>
            <input type="hidden" name="ticketId" value={ticketId} />
            <Field label="Their name" htmlFor="toName"><Input id="toName" name="toName" required autoComplete="off" /></Field>
            <Field label="Their email" htmlFor="toEmail"><Input id="toEmail" name="toEmail" type="email" required autoComplete="off" /></Field>
            {tState && !tState.ok ? <Notice tone="danger">{tState.message}</Notice> : null}
            <Button size="lg" loading={tPending}>Send ticket</Button>
          </form>
        )}
      </Sheet>

      <Sheet open={open === "refund"} onClose={() => setOpen(null)} title="Request a refund">
        {rState?.ok ? <Notice tone="success" className="mb-4">{rState.message}</Notice> : (
          <form action={rAction} className="flex flex-col gap-4 pb-4">
            <p className="text-sm text-muted">{refundPolicy}</p>
            <input type="hidden" name="bookingId" value={bookingId} />
            <Field label="Reason" htmlFor="reason"><Textarea id="reason" name="reason" rows={3} required maxLength={500} /></Field>
            {rState && !rState.ok ? <Notice tone="danger">{rState.message}</Notice> : null}
            <Button size="lg" loading={rPending}>Send request</Button>
          </form>
        )}
      </Sheet>
    </>
  );
}
