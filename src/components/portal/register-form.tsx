"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { registerOrganiser, type FormResult } from "@/app/actions/organiser";
import { cn } from "@/lib/cn";

export function RegisterOrganiserForm({ countries, email, name }: { countries: { code: string; name: string }[]; email: string; name: string }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(registerOrganiser, null);
  const [kind, setKind] = useState<"individual" | "business">("individual");
  const e = state?.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-5">
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-sm font-medium">I&apos;m hosting as</legend>
        {([["individual", "An individual", "Parties, supper clubs, meetups"], ["business", "A business", "Venues, promoters, companies"]] as const).map(([k, l, d]) => (
          <label key={k} className={cn("cursor-pointer rounded-2xl border p-4 transition", kind === k ? "border-accent bg-accent-soft" : "border-white/10 bg-surface")}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
            <span className="block font-semibold">{l}</span><span className="text-sm text-muted">{d}</span>
          </label>
        ))}
      </fieldset>
      <Field label={kind === "business" ? "Brand or trading name" : "Your host name"} htmlFor="name" error={e.name} hint="Shown on your events."><Input id="name" name="name" defaultValue={name} required /></Field>
      {kind === "business" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Registered business name" htmlFor="legalName" error={e.legalName}><Input id="legalName" name="legalName" /></Field>
          <Field label="Company number (optional)" htmlFor="companyNumber"><Input id="companyNumber" name="companyNumber" /></Field>
          <Field label="VAT number (optional)" htmlFor="vatNumber"><Input id="vatNumber" name="vatNumber" /></Field>
          <Field label="Website (optional)" htmlFor="website"><Input id="website" name="website" type="url" placeholder="https://" /></Field>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact email" htmlFor="contactEmail" error={e.contactEmail}><Input id="contactEmail" name="contactEmail" type="email" defaultValue={email} required /></Field>
        <Field label="Phone (optional)" htmlFor="contactPhone"><Input id="contactPhone" name="contactPhone" type="tel" /></Field>
      </div>
      <Field label="Country" htmlFor="country" hint="Where you receive payouts. This sets your currency."><Select id="country" name="country" defaultValue="IE">{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></Field>
      <Field label="About you (optional)" htmlFor="bio"><Textarea id="bio" name="bio" rows={3} maxLength={1000} /></Field>
      <Checkbox name="terms" label={<>I agree to the <a href="/legal/organiser-terms" className="underline" target="_blank">organiser terms</a></>} description="Including accurate event listings, honouring refunds you offer, and paying any taxes due on your sales." />
      {e.terms ? <p className="-mt-3 text-sm text-danger">{e.terms}</p> : null}
      {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
      <Button size="lg" loading={pending}>Create organiser account</Button>
    </form>
  );
}
