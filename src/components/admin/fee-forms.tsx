"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { Sheet } from "@/components/ui/sheet";
import { addFeeVersion, createFeeConfig, type AdminResult } from "@/app/actions/admin-fees";

export interface VersionDefaults { percent: number; fixed: number; min: number | null; max: number | null; bearer: string; tax: number; procPercent: number; procFixed: number; exempt: boolean; applyToFree: boolean }
const blank: VersionDefaults = { percent: 5, fixed: 0.5, min: null, max: null, bearer: "customer", tax: 23, procPercent: 1.5, procFixed: 0.25, exempt: false, applyToFree: false };

function VersionFields({ d }: { d: VersionDefaults }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Percent %" htmlFor="percent"><Input id="percent" name="percent" inputMode="decimal" defaultValue={d.percent} required /></Field>
        <Field label="Fixed per ticket" htmlFor="fixed"><Input id="fixed" name="fixed" inputMode="decimal" defaultValue={d.fixed} required /></Field>
        <Field label="Min per ticket" htmlFor="min"><Input id="min" name="min" inputMode="decimal" defaultValue={d.min ?? ""} placeholder="None" /></Field>
        <Field label="Max per ticket" htmlFor="max"><Input id="max" name="max" inputMode="decimal" defaultValue={d.max ?? ""} placeholder="None" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Fee paid by" htmlFor="bearer"><Select id="bearer" name="bearer" defaultValue={d.bearer}><option value="customer">Customer</option><option value="organiser">Organiser</option><option value="platform">Platform</option></Select></Field>
        <Field label="VAT on fee %" htmlFor="tax"><Input id="tax" name="tax" inputMode="decimal" defaultValue={d.tax} /></Field>
        <Field label="Processing est. %" htmlFor="procPercent"><Input id="procPercent" name="procPercent" inputMode="decimal" defaultValue={d.procPercent} /></Field>
        <Field label="Processing fixed" htmlFor="procFixed"><Input id="procFixed" name="procFixed" inputMode="decimal" defaultValue={d.procFixed} /></Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Checkbox name="exempt" defaultChecked={d.exempt} label="Fee-exempt" description="No commission at all (e.g. charity partners)." />
        <Checkbox name="applyToFree" defaultChecked={d.applyToFree} label="Charge on free tickets" description="Only the fixed part applies." />
      </div>
    </>
  );
}

export function NewFeeConfigButton({ countries }: { countries: { code: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState("country");
  const [state, action, pending] = useActionState<AdminResult, FormData>(createFeeConfig, null);
  return (
    <>
      <Button onClick={() => setOpen(true)} className="rounded-xl">New fee rule</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="New fee rule" className="md:max-w-2xl">
        <form action={action} className="flex flex-col gap-4 pb-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="name"><Input id="name" name="name" required placeholder="Summer promo 3%" /></Field>
            <Field label="Applies to" htmlFor="scope"><Select id="scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="global">Everything (replaces the global rule)</option><option value="country">A country</option><option value="organiser">One organiser</option><option value="event">One event</option><option value="promotional">Promotion (time-limited)</option>
            </Select></Field>
          </div>
          {scope === "country" || scope === "promotional" ? <Field label={scope === "promotional" ? "Country (optional)" : "Country"} htmlFor="country"><Select id="country" name="country" defaultValue={scope === "country" ? "IE" : ""}>{scope === "promotional" ? <option value="">All countries</option> : null}{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></Field> : null}
          {scope === "organiser" || scope === "promotional" ? <Field label={scope === "promotional" ? "Organiser slug (optional)" : "Organiser slug"} htmlFor="organiserSlug"><Input id="organiserSlug" name="organiserSlug" placeholder="skyline-sound" /></Field> : null}
          {scope === "event" ? <Field label="Event slug" htmlFor="eventSlug"><Input id="eventSlug" name="eventSlug" /></Field> : null}
          {scope !== "global" ? <div className="grid grid-cols-2 gap-3"><Field label="Starts (optional)" htmlFor="startsAt"><Input id="startsAt" name="startsAt" type="datetime-local" /></Field><Field label={scope === "promotional" ? "Ends" : "Ends (optional)"} htmlFor="endsAt"><Input id="endsAt" name="endsAt" type="datetime-local" required={scope === "promotional"} /></Field></div> : null}
          <VersionFields d={blank} />
          <Field label="Notes" htmlFor="notes"><Input id="notes" name="notes" placeholder="Why this rule exists" /></Field>
          {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
          <Button size="lg" loading={pending}>Create rule</Button>
        </form>
      </Sheet>
    </>
  );
}

export function EditFeeButton({ configId, name, d }: { configId: string; name: string; d: VersionDefaults }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<AdminResult, FormData>(addFeeVersion, null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-accent">Edit</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Edit: ${name}`} className="md:max-w-2xl">
        <form action={action} className="flex flex-col gap-4 pb-4">
          <input type="hidden" name="configId" value={configId} />
          <Notice>Saving creates a new version. Bookings already made keep the fees they were sold with.</Notice>
          <VersionFields d={d} />
          <Field label="Reason for change" htmlFor="notes"><Input id="notes" name="notes" required /></Field>
          {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
          <Button size="lg" loading={pending}>Save new version</Button>
        </form>
      </Sheet>
    </>
  );
}
