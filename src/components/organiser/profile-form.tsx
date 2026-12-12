"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { updateOrganiserProfile, type FormResult } from "@/app/actions/organiser";

export function OrganiserProfileForm({ o }: { o: { name: string; bio: string; contact_email: string; contact_phone: string | null; website: string | null; logo_url: string | null; slug: string } }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(updateOrganiserProfile, null);
  const e = state?.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <span className="flex size-16 items-center justify-center overflow-hidden rounded-full bg-raised text-xl font-bold">{o.logo_url ? <img src={o.logo_url} alt="" className="size-full object-cover" /> : o.name[0]}</span>
        <label className="text-sm"><span className="mb-1 block font-medium">Logo</span><input type="file" name="logo" accept="image/jpeg,image/png,image/webp" className="text-muted file:mr-3 file:rounded-full file:border-0 file:bg-raised file:px-3 file:py-1.5 file:text-fg" /></label>
      </div>
      <Field label="Name" htmlFor="name" error={e.name} hint={`Public page: /o/${o.slug}`}><Input id="name" name="name" defaultValue={o.name} required /></Field>
      <Field label="About" htmlFor="bio"><Textarea id="bio" name="bio" rows={3} defaultValue={o.bio} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact email" htmlFor="contactEmail" error={e.contactEmail}><Input id="contactEmail" name="contactEmail" type="email" defaultValue={o.contact_email} required /></Field>
        <Field label="Phone" htmlFor="contactPhone"><Input id="contactPhone" name="contactPhone" defaultValue={o.contact_phone ?? ""} /></Field>
      </div>
      <Field label="Website" htmlFor="website" error={e.website}><Input id="website" name="website" type="url" defaultValue={o.website ?? ""} placeholder="https://" /></Field>
      {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
      <Button loading={pending} className="self-start px-8">Save</Button>
    </form>
  );
}
