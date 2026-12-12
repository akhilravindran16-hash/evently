"use server";
import { revalidatePath } from "next/cache";
import { requireOrganiser } from "@/lib/auth/session";
import { UserError } from "@/lib/errors";
import { applyLayout, parseLayout, saveReusableLayout } from "@/lib/organiser/seating";

export type SeatingResult = { ok: boolean; message: string };

const fail = (e: unknown): SeatingResult => {
  if (e instanceof UserError) return { ok: false, message: e.message };
  console.error("seating action failed", e);
  return { ok: false, message: "Something went wrong saving the seat map. Please try again." };
};

/** Save the seat map on an event (or clear it for general admission). */
export async function saveSeatingAction(eventId: string, layout: unknown): Promise<SeatingResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin", "staff"]);
  try {
    const spec = parseLayout(layout);
    const r = await applyLayout(eventId, organiserId, viewer.userId, spec);
    revalidatePath(`/organiser/events/${eventId}`);
    const what = r.mode === "general_admission" ? "General admission saved. No seat map is needed."
      : `Seat map saved: ${r.seats ? `${r.seats.toLocaleString("en-IE")} seats` : ""}${r.seats && r.tables ? " and " : ""}${r.tables ? `${r.tables} tables` : ""}, ${r.capacity.toLocaleString("en-IE")} places in total.`;
    return { ok: true, message: what };
  } catch (e) { return fail(e); }
}

/** Keep a layout for reuse at other events. */
export async function saveLayoutTemplateAction(name: string, layout: unknown): Promise<SeatingResult> {
  const { organiserId, viewer } = await requireOrganiser(["owner", "admin", "staff"]);
  try {
    await saveReusableLayout(organiserId, viewer.userId, String(name), parseLayout(layout));
    return { ok: true, message: `Saved "${String(name).trim()}" to your layouts.` };
  } catch (e) { return fail(e); }
}
