"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { savePlan, type AdminResult } from "@/app/actions/admin";

export function PlanForm({ p, canEdit }: { p: { id: string; code: string; name: string; description: string; price_cents: number; provider_price_id: string | null; max_team_members: number; features: string[]; advanced_analytics: boolean; marketing_tools: boolean; custom_branding: boolean; priority_support: boolean; active: boolean }; canEdit: boolean }) {
  const [state, action, pending] = useActionState<AdminResult, FormData>(savePlan, null);
  const id = (k: string) => `${p.code}-${k}`;
  return (
    <form action={action} className="flex flex-col gap-3">
      <fieldset disabled={!canEdit} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={p.id} />
        <Field label="Name" htmlFor={id("n")}><Input id={id("n")} name="name" defaultValue={p.name} /></Field>
        <Field label="Description" htmlFor={id("d")}><Input id={id("d")} name="description" defaultValue={p.description} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price / month" htmlFor={id("p")}><Input id={id("p")} name="price" inputMode="decimal" defaultValue={p.price_cents / 100} /></Field>
          <Field label="Team seats" htmlFor={id("s")}><Input id={id("s")} name="seats" type="number" min={1} defaultValue={p.max_team_members} /></Field>
        </div>
        <Field label="Stripe price id" htmlFor={id("pr")} hint="From Stripe → Product catalogue. Must be a recurring monthly price."><Input id={id("pr")} name="priceId" defaultValue={p.provider_price_id ?? ""} placeholder="price_…" /></Field>
        <Field label="Features (one per line)" htmlFor={id("f")}><Textarea id={id("f")} name="features" rows={5} defaultValue={p.features.join("\n")} /></Field>
        <Checkbox name="advancedAnalytics" defaultChecked={p.advanced_analytics} label="Advanced analytics" />
        <Checkbox name="marketingTools" defaultChecked={p.marketing_tools} label="Promo codes & marketing" />
        <Checkbox name="customBranding" defaultChecked={p.custom_branding} label="Custom branding" />
        <Checkbox name="prioritySupport" defaultChecked={p.priority_support} label="Priority support" />
        <Checkbox name="active" defaultChecked={p.active} label="Available to organisers" />
        {state ? <Notice tone={state.ok ? "success" : "danger"}>{state.message}</Notice> : null}
        {canEdit ? <Button loading={pending}>Save plan</Button> : null}
      </fieldset>
    </form>
  );
}
