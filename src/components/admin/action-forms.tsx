"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { Sheet } from "@/components/ui/sheet";
import { adminRefund, grantAdmin, moderateEvent, savePlatformSetting, setOrganiserStatus, type AdminResult } from "@/app/actions/admin";

export function OrganiserStatusButton({ id, name, current }: { id: string; name: string; current: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<AdminResult, FormData>(setOrganiserStatus, null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-accent">Review</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={name}>
        <form action={action} className="flex flex-col gap-4 pb-4">
          <input type="hidden" name="id" value={id} />
          <Field label="Set status" htmlFor="status"><Select id="status" name="status" defaultValue={current === "approved" ? "suspended" : "approved"}><option value="approved">Approve</option><option value="rejected">Reject</option><option value="suspended">Suspend</option></Select></Field>
          <Field label="Reason (sent to the organiser; required to reject or suspend)" htmlFor="reason"><Textarea id="reason" name="reason" rows={3} /></Field>
          {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
          <Button size="lg" loading={pending}>Save</Button>
        </form>
      </Sheet>
    </>
  );
}

export function EventModeration({ id, status, featured }: { id: string; status: string; featured: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<AdminResult, FormData>(moderateEvent, null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-accent">Moderate</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Moderate event">
        <form action={action} className="flex flex-col gap-4 pb-4">
          <input type="hidden" name="id" value={id} />
          <Field label="Action" htmlFor="action"><Select id="action" name="action" defaultValue={featured ? "unfeature" : "feature"}>
            {featured ? <option value="unfeature">Remove from featured</option> : <option value="feature">Feature on Discover</option>}
            {status === "removed" ? <option value="restore">Restore listing</option> : <option value="remove">Remove listing (policy breach)</option>}
          </Select></Field>
          <Field label="Reason (required for removal, shown to organiser)" htmlFor="reason"><Textarea id="reason" name="reason" rows={3} /></Field>
          {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
          <Button size="lg" loading={pending}>Apply</Button>
        </form>
      </Sheet>
    </>
  );
}

export function SettingEditor({ k, value }: { k: string; value: unknown }) {
  const [state, action, pending] = useActionState<AdminResult, FormData>(savePlatformSetting, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="key" value={k} />
      <Textarea name="value" rows={Math.min(10, JSON.stringify(value, null, 2).split("\n").length + 1)} defaultValue={JSON.stringify(value, null, 2)} className="font-mono text-xs" />
      <div className="flex items-center gap-3"><Button size="sm" loading={pending}>Save {k}</Button>{state ? <span className={state.ok ? "text-sm text-success" : "text-sm text-danger"}>{state.message}</span> : null}</div>
    </form>
  );
}

export function GrantAdminForm() {
  const [state, action, pending] = useActionState<AdminResult, FormData>(grantAdmin, null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
      <Field label="Email" htmlFor="aemail"><Input id="aemail" name="email" type="email" required /></Field>
      <Field label="Role" htmlFor="arole"><Select id="arole" name="role" defaultValue="support_admin"><option value="support_admin">Support admin</option><option value="finance_admin">Finance admin</option><option value="super_admin">Super admin</option></Select></Field>
      <Button loading={pending}>Grant</Button>
      {state ? <Notice tone={state.ok ? "success" : "danger"} className="sm:col-span-3">{state.message}</Notice> : null}
    </form>
  );
}

export function AdminRefundForm({ bookingId }: { bookingId: string }) {
  const [state, action, pending] = useActionState<AdminResult, FormData>(adminRefund, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <Field label="Reason" htmlFor="rr"><Input id="rr" name="reason" required /></Field>
      <Checkbox name="includeFees" label="Include booking fee" description="Refunds the platform's application fee to the buyer too." />
      {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
      <Button variant="danger" loading={pending}>Refund all valid tickets</Button>
    </form>
  );
}
