import { requireAdmin } from "@/lib/auth/session";
import { PortalShell, type NavItem } from "@/components/portal/shell";

const nav: NavItem[] = [
  { href: "/admin", label: "Overview", icon: "overview", exact: true },
  { href: "/admin/events", label: "Events", icon: "events" },
  { href: "/admin/organisers", label: "Organisers", icon: "organisers" },
  { href: "/admin/customers", label: "Customers", icon: "customers" },
  { href: "/admin/bookings", label: "Bookings", icon: "bookings" },
  { href: "/admin/transactions", label: "Transactions", icon: "transactions" },
  { href: "/admin/commissions", label: "Commissions", icon: "commissions" },
  { href: "/admin/payouts", label: "Payouts", icon: "payouts" },
  { href: "/admin/refunds", label: "Refunds", icon: "refunds" },
  { href: "/admin/reports", label: "Reports", icon: "reports" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const v = await requireAdmin();
  return (
    <PortalShell role="Admin" nav={nav} footer={<div className="rounded-2xl border border-white/8 bg-white/[0.04] p-4 text-sm"><p className="font-medium">{v.fullName ?? v.email}</p><p className="text-muted capitalize">{v.adminRoles.map((r) => r.replace("_", " ")).join(", ")}</p></div>}>
      {children}
    </PortalShell>
  );
}
