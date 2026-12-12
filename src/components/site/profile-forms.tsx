"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { deleteMyAccount, updateProfile, type ProfileResult } from "@/app/actions/profile";

export function ProfileForm({ p }: { p: { full_name: string | null; email: string; phone: string | null; city: string | null; marketing_consent: boolean; notify_email: boolean; analytics_consent: boolean } }) {
  const [state, action, pending] = useActionState<ProfileResult, FormData>(updateProfile, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Full name" htmlFor="fullName"><Input id="fullName" name="fullName" defaultValue={p.full_name ?? ""} autoComplete="name" required /></Field>
      <Field label="Email" htmlFor="email" hint="Your email is how you sign in."><Input id="email" value={p.email} disabled readOnly /></Field>
      <Field label="Phone (optional)" htmlFor="phone"><Input id="phone" name="phone" defaultValue={p.phone ?? ""} autoComplete="tel" inputMode="tel" /></Field>
      <Field label="Home city" htmlFor="city"><Input id="city" name="city" defaultValue={p.city ?? ""} autoComplete="address-level2" /></Field>
      <h3 className="pt-2 font-semibold">Communication</h3>
      <Checkbox name="notifyEmail" defaultChecked={p.notify_email} label="Booking and event updates by email" description="Reminders, changes and cancellations for events you're going to." />
      <Checkbox name="marketing" defaultChecked={p.marketing_consent} label="Recommendations and offers" description="Occasional picks based on what you like. Unsubscribe any time." />
      <Checkbox name="analytics" defaultChecked={p.analytics_consent} label="Help improve TIVIO.ie" description="Allow anonymous usage analytics." />
      {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
      <Button size="lg" loading={pending}>Save changes</Button>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<ProfileResult, FormData>(deleteMyAccount, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <p className="text-sm text-muted">This removes your profile, saved events and notifications. Past booking amounts are kept without your name, because accounting law requires it.</p>
      <Field label="Type DELETE to confirm" htmlFor="confirm"><Input id="confirm" name="confirm" autoComplete="off" /></Field>
      {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
      <Button variant="danger" loading={pending}>Delete my account</Button>
    </form>
  );
}
