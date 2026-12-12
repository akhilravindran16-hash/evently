"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { Sheet } from "@/components/ui/sheet";
import { cancelEventAction, type StepResult } from "@/app/actions/events";
import { createPromo, type PromoResult } from "@/app/actions/promos";

export function PromoForm({ eventId, currency }: { eventId: string; currency: string }) {
  const [state, action, pending] = useActionState<PromoResult, FormData>(createPromo, null);
  const [kind, setKind] = useState("percent");
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1.3fr_1fr_1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="eventId" value={eventId} />
      <Field label="Code" htmlFor="code"><Input id="code" name="code" placeholder="EARLY10" className="uppercase" required /></Field>
      <Field label="Type" htmlFor="kind"><Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}><option value="percent">% off</option><option value="fixed">{currency === "GBP" ? "£" : "€"} off</option></Select></Field>
      <Field label={kind === "percent" ? "Percent" : "Amount"} htmlFor="value"><Input id="value" name="value" inputMode="decimal" required /></Field>
      <Field label="Max uses" htmlFor="maxRedemptions"><Input id="maxRedemptions" name="maxRedemptions" type="number" min={1} placeholder="No limit" /></Field>
      <Button loading={pending}>Create</Button>
      {state ? <Notice tone={state.ok ? "success" : "danger"} className="sm:col-span-5">{state.message}</Notice> : null}
    </form>
  );
}

export function CancelEventButton({ eventId, paidBookings }: { eventId: string; paidBookings: number }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<StepResult, FormData>(cancelEventAction, null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-danger">Cancel event</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Cancel this event?">
        {state?.ok ? <Notice tone="success" className="mb-4">{state.message}</Notice> : (
          <form action={action} className="flex flex-col gap-4 pb-4">
            <input type="hidden" name="eventId" value={eventId} />
            <p className="text-sm text-muted">Sales stop immediately and every ticket holder is emailed. {paidBookings > 0 ? `${paidBookings} paid booking(s) will be refunded in full, including booking fees. The refunded amounts are taken from your Stripe balance.` : "There are no paid bookings to refund."} This can&apos;t be undone.</p>
            <Field label="Message to ticket holders (optional)" htmlFor="reason"><Textarea id="reason" name="reason" rows={2} maxLength={500} /></Field>
            <Field label="Type CANCEL to confirm" htmlFor="confirm"><Input id="confirm" name="confirm" autoComplete="off" /></Field>
            {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
            <Button variant="danger" size="lg" loading={pending}>Cancel event and refund</Button>
          </form>
        )}
      </Sheet>
    </>
  );
}
