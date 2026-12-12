import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { getViewer, hasAdminRole } from "@/lib/auth/session";
import { audit } from "@/lib/audit";

const cell = (v: unknown) => { let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
const dec = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));

/** Finance exports. Amounts in major units; one row per record. */
export async function GET(req: NextRequest) {
  const v = await getViewer();
  if (!v || !hasAdminRole(v)) return new NextResponse("Forbidden", { status: 403 });
  const type = req.nextUrl.searchParams.get("type") ?? "transactions";
  let head: string[], rows: unknown[][];
  if (type === "commissions") {
    if (!hasAdminRole(v, ["super_admin", "finance_admin"])) return new NextResponse("Forbidden", { status: 403 });
    const r = await sql<{ created_at: Date; reference: string; organiser: string; country: string | null; currency: string; commission_cents: number; tax_cents: number; processing_cents: number; bearer: string; rule: string | null; version: number | null; reversal: boolean }[]>`
      select pc.created_at, b.reference, o.name as organiser, pc.country, pc.currency, pc.commission_cents, pc.tax_cents, pc.processing_cents, pc.bearer, fc.name as rule, fv.version, pc.refund_id is not null as reversal
      from platform_commissions pc join bookings b on b.id = pc.booking_id join organisers o on o.id = pc.organiser_id left join fee_versions fv on fv.id = pc.fee_version_id left join fee_configurations fc on fc.id = fv.fee_configuration_id order by pc.created_at`;
    head = ["Date", "Booking", "Organiser", "Country", "Currency", "Commission", "VAT", "Processing", "Fee bearer", "Rule", "Version", "Reversal"];
    rows = r.map((x) => [x.created_at, x.reference, x.organiser, x.country, x.currency, dec(x.commission_cents), dec(x.tax_cents), dec(x.processing_cents), x.bearer, x.rule, x.version, x.reversal ? "yes" : "no"]);
  } else if (type === "organisers") {
    const r = await sql<{ name: string; country: string; status: string; currency: string; gross: number; fees: number; net: number; reversed: number }[]>`
      select o.name, o.country, o.status, b.currency, sum(b.subtotal_cents - b.discount_cents)::int as gross, sum(b.application_fee)::int as fees, sum(b.organiser_net_cents)::int as net,
        coalesce(sum((select sum(r.organiser_reversal_cents) from refunds r where r.booking_id = b.id and r.status in ('approved','processing','succeeded'))), 0)::int as reversed
      from organisers o join (select *, platform_fee_cents + platform_fee_tax_cents as application_fee from bookings where status in ('confirmed','partially_refunded','refunded')) b on b.organiser_id = o.id
      group by o.id, b.currency order by o.name`;
    head = ["Organiser", "Country", "Status", "Currency", "Ticket sales", "Platform fees", "Organiser share", "Refunded from share", "Net"];
    rows = r.map((x) => [x.name, x.country, x.status, x.currency, dec(x.gross), dec(x.fees), dec(x.net), dec(x.reversed), dec(x.net - x.reversed)]);
  } else if (type === "refunds") {
    const r = await sql<{ created_at: Date; reference: string; status: string; amount_cents: number; currency: string; include_fees: boolean; reason: string; provider_refund_id: string | null }[]>`
      select r.created_at, b.reference, r.status, r.amount_cents, b.currency, r.include_fees, r.reason, r.provider_refund_id from refunds r join bookings b on b.id = r.booking_id order by r.created_at`;
    head = ["Date", "Booking", "Status", "Amount", "Currency", "Fees included", "Reason", "Provider refund"];
    rows = r.map((x) => [x.created_at, x.reference, x.status, dec(x.amount_cents), x.currency, x.include_fees ? "yes" : "no", x.reason, x.provider_refund_id]);
  } else {
    const r = await sql<{ created_at: Date; reference: string; status: string; email: string; title: string; organiser: string; currency: string; subtotal_cents: number; discount_cents: number; customer_fee_cents: number; total_cents: number; organiser_net_cents: number; refunded_cents: number }[]>`
      select b.created_at, b.reference, b.status, b.email, e.title, o.name as organiser, b.currency, b.subtotal_cents, b.discount_cents, b.customer_fee_cents, b.total_cents, b.organiser_net_cents, b.refunded_cents
      from bookings b join events e on e.id = b.event_id join organisers o on o.id = b.organiser_id where b.status not in ('pending') order by b.created_at`;
    head = ["Date", "Booking", "Status", "Buyer email", "Event", "Organiser", "Currency", "Subtotal", "Discount", "Booking fee", "Total", "Organiser net", "Refunded"];
    rows = r.map((x) => [x.created_at, x.reference, x.status, x.email, x.title, x.organiser, x.currency, dec(x.subtotal_cents), dec(x.discount_cents), dec(x.customer_fee_cents), dec(x.total_cents), dec(x.organiser_net_cents), dec(x.refunded_cents)]);
  }
  await audit(sql, { actorId: v.userId, actorRole: v.adminRoles[0], action: "report.exported", entityType: "report", entityId: null, after: { type, rows: rows.length } });
  return new NextResponse([head.map(cell).join(","), ...rows.map((r) => r.map(cell).join(","))].join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="evently-${type}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" },
  });
}
