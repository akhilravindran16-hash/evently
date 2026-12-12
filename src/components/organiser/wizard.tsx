"use client";
import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { Check, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { publishAction, saveBasics, saveDate, saveLocation, saveMedia, saveSettings, saveTicketsAction, type StepResult } from "@/app/actions/events";

type Action = (s: StepResult, f: FormData) => Promise<StepResult>;

function StepForm({ action, eventId, children, submit = "Save and continue", back, multipart }: { action: Action; eventId?: string; children: (errors: Record<string, string>) => ReactNode; submit?: string; back?: string; multipart?: boolean }) {
  const [state, act, pending] = useActionState<StepResult, FormData>(action, null);
  const errors = state?.fieldErrors ?? {};
  return (
    <form action={act} className="flex flex-col gap-5">
      {eventId ? <input type="hidden" name="eventId" value={eventId} /> : null}
      {children(errors)}
      {state && !state.ok ? <Notice tone="danger">{state.message}</Notice> : null}
      {state?.ok ? <Notice tone="success">{state.message}</Notice> : null}
      <div className="sticky bottom-0 -mx-5 flex gap-3 border-t border-white/5 bg-surface/95 px-5 py-4 backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        {back ? <Link href={back} className="flex h-12 items-center rounded-full border border-white/15 px-6 font-medium">Back</Link> : null}
        <Button size="lg" loading={pending} className="flex-1 md:flex-none md:px-10">{submit}</Button>
      </div>
    </form>
  );
}

export function Stepper({ steps, current, eventId, done }: { steps: readonly string[]; current: number; eventId?: string; done: boolean[] }) {
  return (
    <ol className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {steps.map((s, i) => {
        const n = i + 1, active = n === current;
        const inner = (
          <span className={cn("flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm whitespace-nowrap", active ? "border-accent bg-accent-soft text-fg" : "border-white/10 text-muted")}>
            <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px] font-semibold", done[i] ? "bg-accent text-ink" : active ? "bg-fg text-ink" : "bg-raised")}>{done[i] ? <Check className="size-3" /> : n}</span>{s}
          </span>
        );
        return <li key={s}>{eventId ? <Link href={`/organiser/events/${eventId}/edit?step=${n}`} aria-current={active ? "step" : undefined}>{inner}</Link> : inner}</li>;
      })}
    </ol>
  );
}

export function BasicsStep({ e, categories }: { e?: { id: string; title: string; summary: string; description: string; category_id: number | null; tags: string[]; lineup: { name: string; role?: string }[] }; categories: { id: number; name: string }[] }) {
  return (
    <StepForm action={saveBasics} eventId={e?.id}>
      {(err) => (<>
        <Field label="Event name" htmlFor="title" error={err.title}><Input id="title" name="title" defaultValue={e?.title} required maxLength={140} placeholder="Rooftop Sessions" /></Field>
        <Field label="Category" htmlFor="categoryId" error={err.categoryId}>
          <Select id="categoryId" name="categoryId" defaultValue={e?.category_id ?? ""} required><option value="" disabled>Choose a category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </Field>
        <Field label="Short summary" htmlFor="summary" hint="One or two lines shown on cards and search. Up to 280 characters." error={err.summary}><Textarea id="summary" name="summary" rows={2} maxLength={280} defaultValue={e?.summary} /></Field>
        <Field label="Description" htmlFor="description" hint="What to expect, who it's for, what's included." error={err.description}><Textarea id="description" name="description" rows={7} defaultValue={e?.description} /></Field>
        <Field label="Tags (optional)" htmlFor="tags" hint="Comma separated, e.g. Nightlife, Outdoor"><Input id="tags" name="tags" defaultValue={e?.tags.join(", ")} /></Field>
        <Field label="Lineup (optional)" htmlFor="lineup" hint="One per line: Name – role"><Textarea id="lineup" name="lineup" rows={3} defaultValue={e?.lineup.map((l) => (l.role ? `${l.name} – ${l.role}` : l.name)).join("\n")} /></Field>
      </>)}
    </StepForm>
  );
}

export function DateStep({ id, v, back }: { id: string; v: { startDate: string; startTime: string; endDate: string; endTime: string; timezone: string }; back: string }) {
  return (
    <StepForm action={saveDate} eventId={id} back={back}>
      {(err) => (<>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Start date" htmlFor="startDate" error={err.startDate}><Input id="startDate" name="startDate" type="date" defaultValue={v.startDate} required /></Field>
          <Field label="Start time" htmlFor="startTime" error={err.startTime}><Input id="startTime" name="startTime" type="time" defaultValue={v.startTime} required /></Field>
          <Field label="End date" htmlFor="endDate" error={err.endDate}><Input id="endDate" name="endDate" type="date" defaultValue={v.endDate} required /></Field>
          <Field label="End time" htmlFor="endTime" error={err.endTime}><Input id="endTime" name="endTime" type="time" defaultValue={v.endTime} required /></Field>
        </div>
        <Field label="Time zone" htmlFor="timezone"><Select id="timezone" name="timezone" defaultValue={v.timezone}><option value="Europe/Dublin">Ireland (Dublin)</option><option value="Europe/London">United Kingdom (London)</option></Select></Field>
      </>)}
    </StepForm>
  );
}

const locTypes = [
  ["venue", "Venue", "A named place, like a bar or hall"], ["address", "Address", "A street address"], ["private", "Private location", "Address shared only with ticket holders"],
  ["meeting_point", "Meeting point", "Meet somewhere, then go together"], ["online", "Online", "A video call or stream"],
] as const;

export function LocationStep({ id, e, countries, back }: { id: string; e: { location_type: string; location_name: string | null; address_line: string | null; city: string | null; postcode: string | null; country: string; lat: number | null; lng: number | null; online_url: string | null; private_location_note: string | null; meeting_point_note: string | null }; countries: { code: string; name: string }[]; back: string }) {
  const [t, setT] = useState(e.location_type);
  return (
    <StepForm action={saveLocation} eventId={id} back={back}>
      {(err) => (<>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Where is it?</legend>
          {locTypes.map(([k, l, d]) => (
            <label key={k} className={cn("cursor-pointer rounded-2xl border p-4", t === k ? "border-accent bg-accent-soft" : "border-white/10 bg-raised/40")}>
              <input type="radio" name="locationType" value={k} checked={t === k} onChange={() => setT(k)} className="sr-only" /><span className="block font-medium">{l}</span><span className="text-sm text-muted">{d}</span>
            </label>
          ))}
        </fieldset>
        {t === "online" ? (
          <Field label="Join link" htmlFor="onlineUrl" hint="Only shown to people with a ticket." error={err.onlineUrl}><Input id="onlineUrl" name="onlineUrl" type="url" defaultValue={e.online_url ?? ""} placeholder="https://" /></Field>
        ) : (<>
          <Field label={t === "venue" ? "Venue name" : t === "meeting_point" ? "Meeting point name" : "Place name (optional)"} htmlFor="locationName"><Input id="locationName" name="locationName" defaultValue={e.location_name ?? ""} /></Field>
          <Field label={t === "private" ? "Full address (hidden until booking)" : "Street address"} htmlFor="addressLine"><Input id="addressLine" name="addressLine" defaultValue={e.address_line ?? ""} autoComplete="street-address" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Town or city" htmlFor="city" error={err.city}><Input id="city" name="city" defaultValue={e.city ?? ""} required /></Field>
            <Field label="Postcode / Eircode" htmlFor="postcode"><Input id="postcode" name="postcode" defaultValue={e.postcode ?? ""} /></Field>
          </div>
          {t === "private" ? <Field label="Note for ticket holders" htmlFor="privateNote" hint="E.g. door code or which bell to ring. Shown only on tickets."><Textarea id="privateNote" name="privateNote" rows={2} defaultValue={e.private_location_note ?? ""} /></Field> : null}
          {t === "meeting_point" ? <Field label="Meeting instructions" htmlFor="meetingPoint"><Textarea id="meetingPoint" name="meetingPoint" rows={2} defaultValue={e.meeting_point_note ?? ""} /></Field> : null}
          <details className="rounded-2xl bg-raised/40 p-4 text-sm">
            <summary className="cursor-pointer font-medium">Map pin (optional)</summary>
            <p className="mt-2 text-muted">Paste coordinates to show a map and enable &quot;near me&quot; search. {t === "private" ? "For private locations, use an approximate point." : ""}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Latitude" htmlFor="lat" error={err.lat}><Input id="lat" name="lat" inputMode="decimal" defaultValue={e.lat ?? ""} /></Field>
              <Field label="Longitude" htmlFor="lng" error={err.lng}><Input id="lng" name="lng" inputMode="decimal" defaultValue={e.lng ?? ""} /></Field>
            </div>
          </details>
        </>)}
        <Field label="Country" htmlFor="country"><Select id="country" name="country" defaultValue={e.country}>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></Field>
      </>)}
    </StepForm>
  );
}

export function MediaStep({ id, cover, images, back }: { id: string; cover: string | null; images: { id: string; url: string }[]; back: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <StepForm action={saveMedia} eventId={id} back={back} multipart>
      {(err) => (<>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Cover image</span>
          <label className={cn("relative flex aspect-[2/1] cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-card border border-dashed bg-raised/40 text-muted", err.cover ? "border-danger" : "border-white/15")}>
            {preview || cover ? <img src={preview ?? cover!} alt="Cover preview" className="absolute inset-0 size-full object-cover" /> : null}
            <span className="relative flex items-center gap-2 rounded-full bg-ink/70 px-4 py-2 text-sm text-fg backdrop-blur"><ImagePlus className="size-4" />{cover || preview ? "Replace image" : "Upload image"}</span>
            <input type="file" name="cover" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(ev) => { const f = ev.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : null); }} />
          </label>
          <p className="text-[13px] text-muted">JPEG, PNG or WebP up to 4 MB. Landscape, at least 1600 × 800, works best. Only upload images you have the rights to use.</p>
          {err.cover ? <p className="text-sm text-danger">Add a cover image.</p> : null}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Gallery (optional)</span>
          <span className="text-[13px] text-muted">Add a few at a time: each save can carry up to 4 MB of images.</span>
          {images.length ? (
            <div className="grid grid-cols-3 gap-2">
              {images.map((i) => (
                <label key={i.id} className="group relative aspect-square overflow-hidden rounded-xl">
                  <img src={i.url} alt="" className="size-full object-cover" />
                  <input type="checkbox" name="removeImage" value={i.id} className="peer sr-only" />
                  <span className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-ink/70 peer-checked:bg-danger"><X className="size-4" /></span>
                  <span className="absolute inset-0 hidden items-center justify-center bg-ink/70 text-sm peer-checked:flex">Will be removed</span>
                </label>
              ))}
            </div>
          ) : null}
          <input type="file" name="gallery" multiple accept="image/jpeg,image/png,image/webp" className="text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-raised file:px-4 file:py-2 file:text-fg" />
        </div>
      </>)}
    </StepForm>
  );
}

export interface TicketDraft { id?: string; name: string; description: string; kind: string; price: string; quantity: string; admits: string; maxPerOrder: string; salesStart: string; salesEnd: string; visibility: string; accessCode: string; sold: number }
const blank = (): TicketDraft => ({ name: "General Admission", description: "", kind: "general_admission", price: "", quantity: "100", admits: "1", maxPerOrder: "10", salesStart: "", salesEnd: "", visibility: "public", accessCode: "", sold: 0 });

export function TicketsStep({ id, initial, currency, back, feeHint }: { id: string; initial: TicketDraft[]; currency: string; back: string; feeHint: string }) {
  const [rows, setRows] = useState<TicketDraft[]>(initial.length ? initial : [blank()]);
  const set = (i: number, patch: Partial<TicketDraft>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const payload = JSON.stringify(rows.map((r) => ({
    id: r.id, name: r.name, description: r.description, kind: r.kind, priceCents: Math.round(Number(r.price || 0) * 100), quantity: Number(r.quantity || 0),
    admits: Number(r.admits || 1), maxPerOrder: Number(r.maxPerOrder || 10), salesStart: r.salesStart ? new Date(r.salesStart).toISOString() : null,
    salesEnd: r.salesEnd ? new Date(r.salesEnd).toISOString() : null, visibility: r.visibility, accessCode: r.accessCode || null,
  })));
  const symbol = currency === "GBP" ? "£" : "€";
  return (
    <StepForm action={saveTicketsAction} eventId={id} back={back}>
      {() => (<>
        <input type="hidden" name="tickets" value={payload} />
        <p className="text-sm text-muted">{feeHint}</p>
        {rows.map((r, i) => (
          <div key={r.id ?? `new-${i}`} className="flex flex-col gap-4 rounded-card border border-white/10 bg-raised/30 p-4">
            <div className="flex items-start gap-3">
              <Field label="Ticket name" htmlFor={`n${i}`} className="flex-1"><Input id={`n${i}`} value={r.name} onChange={(e) => set(i, { name: e.target.value })} required maxLength={80} /></Field>
              <button type="button" aria-label="Remove ticket type" disabled={rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="mt-7 flex size-11 items-center justify-center rounded-full bg-raised text-muted hover:text-danger disabled:opacity-30"><Trash2 className="size-4" /></button>
            </div>
            {r.sold > 0 ? <p className="-mt-2 text-xs text-warning">{r.sold} sold. Quantity can&apos;t go below this; removing it stops sales instead of deleting it.</p> : null}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={`Price (${symbol})`} htmlFor={`p${i}`} hint="0 for free"><Input id={`p${i}`} inputMode="decimal" value={r.price} placeholder="0.00" onChange={(e) => set(i, { price: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
              <Field label="Quantity" htmlFor={`q${i}`}><Input id={`q${i}`} type="number" min={Math.max(1, r.sold)} value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value })} /></Field>
              <Field label="Type" htmlFor={`k${i}`}><Select id={`k${i}`} value={r.kind} onChange={(e) => set(i, { kind: e.target.value })}>
                <option value="general_admission">General admission</option><option value="early_bird">Early bird</option><option value="standard">Standard</option><option value="vip">VIP</option><option value="group">Group</option>
              </Select></Field>
              <Field label="Max per order" htmlFor={`m${i}`}><Input id={`m${i}`} type="number" min={1} max={50} value={r.maxPerOrder} onChange={(e) => set(i, { maxPerOrder: e.target.value })} /></Field>
            </div>
            <Field label="Description (optional)" htmlFor={`d${i}`}><Input id={`d${i}`} value={r.description} maxLength={300} onChange={(e) => set(i, { description: e.target.value })} placeholder="Entry to the event" /></Field>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-muted">More options</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {r.kind === "group" ? <Field label="People per ticket" htmlFor={`a${i}`}><Input id={`a${i}`} type="number" min={1} max={50} value={r.admits} onChange={(e) => set(i, { admits: e.target.value })} /></Field> : null}
                <Field label="Sales start" htmlFor={`ss${i}`}><Input id={`ss${i}`} type="datetime-local" value={r.salesStart} onChange={(e) => set(i, { salesStart: e.target.value })} /></Field>
                <Field label="Sales end" htmlFor={`se${i}`}><Input id={`se${i}`} type="datetime-local" value={r.salesEnd} onChange={(e) => set(i, { salesEnd: e.target.value })} /></Field>
                <Field label="Visibility" htmlFor={`v${i}`}><Select id={`v${i}`} value={r.visibility} onChange={(e) => set(i, { visibility: e.target.value })}><option value="public">Public</option><option value="hidden">Hidden (direct link only)</option><option value="code_only">Unlock with a code</option></Select></Field>
                {r.visibility === "code_only" ? <Field label="Access code" htmlFor={`c${i}`}><Input id={`c${i}`} value={r.accessCode} onChange={(e) => set(i, { accessCode: e.target.value })} /></Field> : null}
              </div>
            </details>
          </div>
        ))}
        <button type="button" onClick={() => setRows((r) => [...r, { ...blank(), name: r.length === 1 ? "VIP" : "", quantity: "50" }])} className="flex h-12 items-center justify-center gap-2 rounded-full border border-dashed border-white/20 font-medium hover:bg-raised"><Plus className="size-4" />Add ticket type</button>
      </>)}
    </StepForm>
  );
}

export function SettingsStep({ id, e, back }: { id: string; e: { capacity: number | null; age_restriction: number | null; refund_policy: string; transfers_enabled: boolean; waitlist_enabled: boolean; accessibility_info: string | null; policies: string | null }; back: string }) {
  return (
    <StepForm action={saveSettings} eventId={id} back={back}>
      {(err) => (<>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Total capacity (optional)" htmlFor="capacity" hint="Caps people across all ticket types." error={err.capacity}><Input id="capacity" name="capacity" type="number" min={1} defaultValue={e.capacity ?? ""} /></Field>
          <Field label="Minimum age (optional)" htmlFor="ageRestriction" error={err.ageRestriction}><Input id="ageRestriction" name="ageRestriction" type="number" min={0} max={25} defaultValue={e.age_restriction ?? ""} /></Field>
        </div>
        <Field label="Refund policy" htmlFor="refundPolicy" hint="Shown before checkout. If you cancel the event, buyers are always refunded in full.">
          <Select id="refundPolicy" name="refundPolicy" defaultValue={e.refund_policy}>
            <option value="until_7_days">Refunds up to 7 days before</option><option value="until_24_hours">Refunds up to 24 hours before</option><option value="any_time">Refunds any time before the event</option><option value="no_refunds">No refunds</option>
          </Select>
        </Field>
        <Checkbox name="transfers" defaultChecked={e.transfers_enabled} label="Allow ticket transfers" description="Guests can send tickets to friends. The QR code changes on transfer." />
        <Checkbox name="waitlist" defaultChecked={e.waitlist_enabled} label="Waitlist when sold out" description="We email people in order when tickets free up." />
        <Field label="Accessibility (optional)" htmlFor="accessibility"><Textarea id="accessibility" name="accessibility" rows={2} defaultValue={e.accessibility_info ?? ""} placeholder="Step-free access, accessible toilets, quiet area…" /></Field>
        <Field label="Other policies (optional)" htmlFor="policies"><Textarea id="policies" name="policies" rows={2} defaultValue={e.policies ?? ""} placeholder="Dress code, ID required, what to bring…" /></Field>
      </>)}
    </StepForm>
  );
}

export function PublishStep({ id, ready, canPublish, status, back }: { id: string; ready: boolean; canPublish: boolean; status: string; back: string }) {
  const [when, setWhen] = useState("now");
  if (!["draft", "scheduled"].includes(status)) return <Notice tone="success">This event is live. Changes you make in any step are saved straight away.</Notice>;
  return (
    <StepForm action={publishAction} eventId={id} back={back} submit={when === "now" ? "Publish event" : "Schedule"}>
      {() => (<>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">When should it go live?</legend>
          <label className="flex items-center gap-3"><input type="radio" name="when" value="now" checked={when === "now"} onChange={() => setWhen("now")} className="accent-[var(--color-accent)]" />Publish now</label>
          <label className="flex items-center gap-3"><input type="radio" name="when" value="schedule" checked={when === "schedule"} onChange={() => setWhen("schedule")} className="accent-[var(--color-accent)]" />Schedule for later</label>
        </fieldset>
        {when === "schedule" ? <div className="grid grid-cols-2 gap-4"><Field label="Date" htmlFor="publishDate"><Input id="publishDate" name="publishDate" type="date" required /></Field><Field label="Time" htmlFor="publishTime"><Input id="publishTime" name="publishTime" type="time" required /></Field></div> : null}
        {!canPublish ? <Notice>Only owners and admins can publish. Ask one of them to review this event.</Notice> : !ready ? <Notice tone="warning">Finish the items above before publishing.</Notice> : null}
      </>)}
    </StepForm>
  );
}
