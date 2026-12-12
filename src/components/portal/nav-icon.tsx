import { BarChart3, Banknote, CalendarDays, CircleDollarSign, FileText, Home, LayoutGrid, Percent, ScanLine, Settings, ShieldAlert, Tag, Ticket, UserRound, Users, Wallet, ScrollText, Layers, CalendarPlus, Armchair, Undo2, BookOpenCheck } from "lucide-react";

const icons = { home: Home, overview: LayoutGrid, events: CalendarDays, attendees: Users, sales: CircleDollarSign, analytics: BarChart3, team: Users, settings: Settings,
  organisers: UserRound, customers: UserRound, transactions: Banknote, commissions: Percent, payouts: Wallet, reports: FileText, scan: ScanLine, promos: Tag,
  tickets: Ticket, risk: ShieldAlert, audit: ScrollText, plans: Layers, create: CalendarPlus, seating: Armchair, refunds: Undo2, bookings: BookOpenCheck } as const;
export type NavIconName = keyof typeof icons;
export function NavIcon({ name, className }: { name: NavIconName; className?: string }) {
  const I = icons[name];
  return <I className={className} aria-hidden />;
}
