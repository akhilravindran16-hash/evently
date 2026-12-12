"use client";
import { LogOut } from "lucide-react";
import { signOut } from "@/app/actions/auth";

/** Signs out and clears tickets cached on this device for offline entry. */
export function SignOutForm() {
  return (
    <form action={signOut} onSubmit={() => navigator.serviceWorker?.controller?.postMessage("clear-private")}>
      <button className="flex w-full items-center justify-center gap-2 rounded-card bg-surface py-4 font-medium text-danger hover:bg-raised"><LogOut className="size-4" />Log out</button>
    </form>
  );
}
