"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { Sheet } from "@/components/ui/sheet";
import { decideRefundRequest, refundBookingAction, type AttendeeResult } from "@/app/actions/attendees";

export function RefundBookingButton({ bookingId, reference, tickets }: { bookingId: string; reference: string; tickets: { id: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<AttendeeResult, FormData>(refundBookingAction, null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-muted hover:text-fg">Refund</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Refund ${reference}`}>
        {state?.ok ? <Notice tone="success" className="mb-4">{state.message}</Notice> : (
          <form action={action} className="flex flex-col gap-4 pb-4">
            <input type="hidden" name="bookingId" value={bookingId} />
            <fieldset className="flex flex-col gap-2"><legend className="mb-1 text-sm font-medium">Tickets to refund</legend>
              {tickets.map((t) => <Checkbox key={t.id} name="ticketId" value={t.id} defaultChecked label={t.label} />)}
            </fieldset>
            <Checkbox name="includeFees" label="Also refund the booking fee" description="Off by default. Booking fees are refunded automatically if you cancel the event." />
            <Field label="Reason (optional)" htmlFor="reason"><Input id="reason" name="reason" /></Field>
            <p className="text-sm text-muted">The ticket price comes out of your Stripe balance. Refunded tickets stop working immediately and go back on sale.</p>
            {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
            <Button size="lg" variant="danger" loading={pending}>Send refund</Button>
          </form>
        )}
      </Sheet>
    </>
  );
}

export function RefundRequestActions({ refundId }: { refundId: string }) {
  const [state, action, pending] = useActionState<AttendeeResult, FormData>(decideRefundRequest, null);
  const [decline, setDecline] = useState(false);
  if (state?.ok) return <Notice tone="success">{state.message}</Notice>;
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="refundId" value={refundId} />
      {decline ? <Field label="Note to the buyer (optional)" htmlFor={`n${refundId}`}><Textarea id={`n${refundId}`} name="note" rows={2} /></Field> : <Checkbox name="includeFees" label="Include booking fee" />}
      {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
      <div className="flex gap-2">
        {decline ? (<>
          <Button name="decision" value="decline" variant="danger" loading={pending}>Decline request</Button>
          <Button type="button" variant="ghost" onClick={() => setDecline(false)}>Back</Button>
        </>) : (<>
          <Button name="decision" value="approve" loading={pending}>Approve refund</Button>
          <Button type="button" variant="outline" onClick={() => setDecline(true)}>Decline</Button>
        </>)}
      </div>
    </form>
  );
}
