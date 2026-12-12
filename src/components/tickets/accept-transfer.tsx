"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/states";
import { acceptTicketTransfer, type ActionResult } from "@/app/actions/tickets";

export function AcceptTransfer({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(acceptTicketTransfer, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
      <Button size="lg" loading={pending}>Accept ticket</Button>
    </form>
  );
}
