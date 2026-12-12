/** "Sat 14 Jun" in the event's time zone. */
export function shortDay(d: Date | string, tz = "Europe/Dublin") {
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}
export function clock(d: Date | string, tz = "Europe/Dublin") {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(d));
}
/** "Sat 14 Jun · 18:00" */
export function formatEventDate(d: Date | string, tz = "Europe/Dublin", opts: { withTime?: boolean } = { withTime: true }) {
  return opts.withTime === false ? shortDay(d, tz) : `${shortDay(d, tz)} · ${clock(d, tz)}`;
}
/** "Sat 14 Jun, 18:00 – 23:00" */
export function formatEventRange(start: Date | string, end: Date | string, tz = "Europe/Dublin") {
  return `${shortDay(start, tz)}, ${clock(start, tz)} – ${clock(end, tz)}`;
}
export function formatTimeRange(start: Date | string, end: Date | string, tz = "Europe/Dublin") {
  const f = new Intl.DateTimeFormat("en-IE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz });
  return `${f.format(new Date(start))} – ${f.format(new Date(end))}`;
}
export function formatLongDate(d: Date | string, tz = "Europe/Dublin") {
  return new Intl.DateTimeFormat("en-IE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(new Date(d));
}
export function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "event";
}
export function money(cents: number, currency = "EUR") {
  if (cents === 0) return "Free";
  return new Intl.NumberFormat("en-IE", { style: "currency", currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
}
/** Financial amount: never shows "Free", whole numbers without decimals. */
export function amount(cents: number, currency = "EUR") {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(cents / 100);
}
/** Headline figure rounded to whole units, e.g. "€124,320". */
export function amountWhole(cents: number, currency = "EUR") {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency, maximumFractionDigits: 0 }).format(Math.round(cents / 100));
}
export function moneyExact(cents: number, currency = "EUR") {
  return new Intl.NumberFormat("en-IE", { style: "currency", currency }).format(cents / 100);
}

export const refundCopy: Record<string, string> = {
  no_refunds: "No refunds unless the event is cancelled.",
  until_7_days: "Refunds available up to 7 days before the event.",
  until_24_hours: "Refunds available up to 24 hours before the event.",
  any_time: "Refunds available any time before the event starts.",
};
