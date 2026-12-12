"use client";
import { useActionState, useState } from "react";
import { ArrowRight, CalendarDays, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { quickCreateEvent, type StepResult } from "@/app/actions/events";

/** The three steps of creating an event, as on the app: details, tickets, publish. */
export function ThreeSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Event Details", "Tickets", "Publish"];
  return (
    <ol className="flex items-center gap-2 text-[13px]" aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2" aria-current={i + 1 === current ? "step" : undefined}>
          <span className={cn("flex size-6 items-center justify-center rounded-full text-[12px] font-semibold", i + 1 === current ? "bg-accent text-ink" : i + 1 < current ? "bg-accent/25 text-accent" : "bg-raised text-muted")}>{i + 1 < current ? <Check className="size-3.5" /> : i + 1}</span>
          <span className={i + 1 === current ? "text-fg" : "text-muted"}>{s}</span>
          {i < 2 ? <ArrowRight className="size-3.5 text-faint" aria-hidden /> : null}
        </li>
      ))}
    </ol>
  );
}

export function QuickCreate({ categories, venues, defaultCategory }: { categories: { id: number; name: string }[]; venues: { name: string; city: string }[]; defaultCategory?: number }) {
  const [state, act, pending] = useActionState<StepResult, FormData>(quickCreateEvent, null);
  const err = state?.fieldErrors ?? {};
  const [venue, setVenue] = useState(venues.length ? `${venues[0].name}|${venues[0].city}` : "new");
  const [type, setType] = useState<"general_admission" | "reserved">("general_admission");
  return (
    <form action={act} className="flex flex-col gap-4">
      <Field label="Event Title *" htmlFor="title" error={err.title}><Input id="title" name="title" required maxLength={140} placeholder="Indian Music Concert" /></Field>
      <Field label="Category *" htmlFor="categoryId" error={err.categoryId}>
        <Select id="categoryId" name="categoryId" required defaultValue={defaultCategory ?? ""}>
          <option value="" disabled>Choose a category</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <Field label="Date & Time *" htmlFor="startsAt" error={err.startsAt}>
        <div className="relative">
          <CalendarDays className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
          <Input id="startsAt" name="startsAt" type="datetime-local" required className="pl-11 [color-scheme:dark]" />
        </div>
      </Field>
      <Field label="Venue *" htmlFor="venue" error={err.venue}>
        <Select id="venue" name="venue" value={venue} onChange={(e) => setVenue(e.target.value)}>
          {venues.map((v) => <option key={`${v.name}|${v.city}`} value={`${v.name}|${v.city}`}>{v.name}, {v.city}</option>)}
          <option value="new">+ Add a new venue</option>
        </Select>
      </Field>
      {venue === "new" ? (
        <div className="grid grid-cols-[1.4fr_1fr] gap-3">
          <Field label="Venue name" htmlFor="venueName" error={err.venueName}><Input id="venueName" name="venueName" required maxLength={120} /></Field>
          <Field label="Town or city" htmlFor="venueCity" error={err.venueCity}><Input id="venueCity" name="venueCity" required maxLength={80} /></Field>
        </div>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Event Type *</legend>
        {([["general_admission", "General Admission"], ["reserved", "Reserved Seating"]] as const).map(([k, l]) => (
          <label key={k} className={cn("flex h-12 cursor-pointer items-center gap-3 rounded-control border bg-surface px-4 transition", type === k ? "border-accent/70" : "border-edge")}>
            <input type="radio" name="eventType" value={k} checked={type === k} onChange={() => setType(k)} className="sr-only" />
            <span className={cn("flex size-5 items-center justify-center rounded-full border-2", type === k ? "border-accent" : "border-white/40")}>{type === k ? <span className="size-2.5 rounded-full bg-accent" /> : null}</span>
            <span className="text-[15px]">{l}</span>
          </label>
        ))}
        {type === "reserved" ? <p className="text-xs text-muted">After tickets, you&apos;ll draw the seat map so buyers can pick seats.</p> : null}
      </fieldset>
      {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
      <Button size="lg" loading={pending} className="mt-2">Continue <ArrowRight className="size-5" /></Button>
      <p className="text-center text-xs text-faint">Saved as a draft. Nothing is public until you publish.</p>
    </form>
  );
}
