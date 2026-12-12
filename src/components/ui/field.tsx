import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export const inputClass =
  "w-full rounded-2xl bg-raised px-4 h-12 text-[15px] text-fg placeholder:text-faint outline-none ring-1 ring-transparent focus:ring-accent/70 transition aria-invalid:ring-danger";

export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-fg">{label}</label>
      {children}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : hint ? <p className="text-[13px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...rest} />;
}

export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "h-auto min-h-28 py-3 leading-relaxed", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <select className={cn(inputClass, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%239a9aa1%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_1rem_center] bg-no-repeat pr-10", className)} {...rest}>
      {children}
    </select>
  );
}

export function Checkbox({ label, description, className, ...rest }: ComponentProps<"input"> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3", className)}>
      <input type="checkbox" className="peer mt-0.5 size-5 shrink-0 appearance-none rounded-md bg-raised ring-1 ring-line checked:bg-accent checked:ring-accent bg-center bg-no-repeat checked:bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%230a0a0b%22 stroke-width=%223.5%22><path d=%22M5 12.5l4.5 4.5L19 7%22/></svg>')]" {...rest} />
      <span className="flex flex-col">
        <span className="text-[15px] text-fg">{label}</span>
        {description ? <span className="text-[13px] text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

/** Segmented choice built on radio inputs, so it works without JavaScript. */
export function Segmented({ name, options, defaultValue, className }: { name: string; options: { value: string; label: string }[]; defaultValue?: string; className?: string }) {
  return (
    <div className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-raised p-1", className)}>
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input type="radio" name={name} value={o.value} defaultChecked={defaultValue === o.value} className="peer sr-only" />
          <span className="flex h-9 items-center justify-center rounded-full text-sm font-medium text-muted transition peer-checked:bg-fg peer-checked:text-ink">{o.label}</span>
        </label>
      ))}
    </div>
  );
}
