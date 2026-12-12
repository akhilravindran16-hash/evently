"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

/** Bottom sheet on mobile, centred modal on desktop. Uses the native <dialog> for focus trapping and Esc. */
export function Sheet({ open, onClose, title, children, className }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={cn(
        "m-0 mt-auto w-full max-w-none bg-transparent p-0 text-fg backdrop:bg-black/70 backdrop:backdrop-blur-sm open:animate-sheet-up",
        "md:m-auto md:max-w-lg",
        className,
      )}
    >
      <div className="max-h-[88dvh] overflow-y-auto rounded-t-sheet bg-surface px-5 pt-3 pb-safe md:rounded-sheet md:pb-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line md:hidden" aria-hidden />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-full bg-raised"><X className="size-4" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmSheet({ open, onClose, title, body, confirmLabel, onConfirm, danger, children }: { open: boolean; onClose: () => void; title: string; body: ReactNode; confirmLabel: string; onConfirm?: () => void; danger?: boolean; children?: ReactNode }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-5">
        <div className="text-[15px] leading-relaxed text-muted">{body}</div>
        {children ?? (
          <div className="flex gap-3">
            <button onClick={onClose} className="h-12 flex-1 rounded-full bg-raised font-semibold">Cancel</button>
            <button onClick={onConfirm} className={cn("h-12 flex-1 rounded-full font-semibold", danger ? "bg-danger text-white" : "bg-accent text-accent-ink")}>{confirmLabel}</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
