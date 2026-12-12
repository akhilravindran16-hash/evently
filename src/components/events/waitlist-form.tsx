"use client";
import { useActionState } from "react";
import { joinWaitlist } from "@/app/actions/waitlist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";

export function WaitlistForm({ eventId, email }: { eventId: string; email?: string }) {
  const [state, action, pending] = useActionState(joinWaitlist, null);
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-lg font-semibold">Sold out. Join the waitlist</h2>
      <p className="text-sm text-muted">If tickets are released or refunded, the waitlist hears first.</p>
      {state?.ok ? (
        <Notice tone="success">{state.message}</Notice>
      ) : (
        <form action={action} className="flex flex-col gap-3 sm:flex-row">
          <input type="hidden" name="eventId" value={eventId} />
          <Input type="email" name="email" required defaultValue={email} placeholder="you@example.com" aria-label="Email" />
          <Button loading={pending} className="shrink-0">Join waitlist</Button>
        </form>
      )}
      {state && !state.ok ? <p className="text-sm text-danger">{state.message}</p> : null}
    </section>
  );
}
