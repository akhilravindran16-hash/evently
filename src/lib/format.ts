export function formatEventDate(d: Date | string, tz = "Europe/Dublin", opts: { withTime?: boolean } = { withTime: true }) {
  const date = new Date(d);
  const day = new Intl.DateTimeFormat("en-IE", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(date);
  if (!opts.withTime) return day;
  const time = new Intl.DateTimeFormat("en-IE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(date);
  return `${day} · ${time}`;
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
