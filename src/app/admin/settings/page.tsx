import type { Metadata } from "next";
import { sql } from "@/lib/db";
import { hasAdminRole, requireAdmin } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { LinkTabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/card";
import { DataTable, SearchBar, str } from "@/components/admin/table";
import { GrantAdminForm, SettingEditor } from "@/components/admin/action-forms";
import { revokeAdmin, toggleCountry } from "@/app/actions/admin";

export const metadata: Metadata = { title: "Settings" };

export default async function AdminSettings({ searchParams }: PageProps<"/admin/settings">) {
  const v = await requireAdmin();
  const sp = await searchParams;
  const tab = ["platform", "countries", "admins", "audit", "integrations"].includes(str(sp.tab)) ? str(sp.tab) : "platform";
  const isSuper = hasAdminRole(v, ["super_admin"]);
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <h1 className="text-[28px] font-semibold tracking-tight">Settings</h1>
      <LinkTabs className="max-w-3xl" active={tab} tabs={[["platform", "Platform"], ["countries", "Countries"], ["integrations", "Integrations"], ["admins", "Admins"], ["audit", "Audit log"]].map(([k, l]) => ({ key: k, label: l, href: `/admin/settings?tab=${k}` }))} />
      {tab === "platform" ? <Platform canEdit={isSuper} /> : tab === "countries" ? <Countries canEdit={isSuper} /> : tab === "admins" ? <Admins canEdit={isSuper} me={v.userId} /> : tab === "integrations" ? <Integrations /> : <Audit q={str(sp.q)} />}
    </div>
  );
}

async function Platform({ canEdit }: { canEdit: boolean }) {
  const rows = await sql<{ key: string; value: unknown; updated_at: Date }[]>`select key, value, updated_at from platform_settings order by key`;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {rows.map((r) => (
        <section key={r.key} className="flex flex-col gap-2 rounded-card bg-surface p-5">
          <div className="flex items-center justify-between"><h2 className="font-semibold capitalize">{r.key}</h2><span className="text-xs text-faint">Updated {r.updated_at.toLocaleDateString("en-IE")}</span></div>
          {canEdit ? <SettingEditor k={r.key} value={r.value} /> : <pre className="overflow-x-auto rounded-xl bg-raised p-3 text-xs">{JSON.stringify(r.value, null, 2)}</pre>}
        </section>
      ))}
    </div>
  );
}

async function Countries({ canEdit }: { canEdit: boolean }) {
  const rows = await sql<{ code: string; name: string; currency: string; default_timezone: string; vat_rate_bps: number; enabled: boolean }[]>`select * from countries order by enabled desc, name`;
  return (
    <>
      <p className="text-sm text-muted">Turning a country on lets organisers register there. Before enabling a new market, add its fee rule under Commissions and get local tax and legal advice.</p>
      <DataTable min={600} head={["Country", "Currency", "Time zone", "Standard VAT", "Status", ""]} rows={rows.map((c) => [
        `${c.name} (${c.code})`, c.currency, c.default_timezone, `${c.vat_rate_bps / 100}%`, <Badge key="s" tone={c.enabled ? "success" : "neutral"}>{c.enabled ? "Live" : "Off"}</Badge>,
        canEdit ? <form key="t" action={toggleCountry}><input type="hidden" name="code" value={c.code} /><button className="text-sm text-accent">{c.enabled ? "Turn off" : "Turn on"}</button></form> : null,
      ])} />
    </>
  );
}

async function Admins({ canEdit, me }: { canEdit: boolean; me: string }) {
  const rows = await sql<{ user_id: string; role: string; email: string; full_name: string | null; created_at: Date }[]>`
    select a.user_id, a.role, p.email, p.full_name, a.created_at from admin_roles a join profiles p on p.id = a.user_id order by a.created_at`;
  return (
    <>
      {canEdit ? <section className="rounded-card bg-surface p-5"><GrantAdminForm /></section> : null}
      <DataTable min={600} head={["Person", "Role", "Since", ""]} rows={rows.map((a) => [
        <span key="n"><span className="block font-medium">{a.full_name ?? a.email}</span><span className="text-muted">{a.email}</span></span>, a.role.replace("_", " "), a.created_at.toLocaleDateString("en-IE"),
        canEdit && !(a.user_id === me && a.role === "super_admin") ? <form key="r" action={revokeAdmin}><input type="hidden" name="userId" value={a.user_id} /><input type="hidden" name="role" value={a.role} /><button className="text-sm text-danger">Revoke</button></form> : null,
      ])} />
    </>
  );
}

function Integrations() {
  const items = [
    ["Supabase (auth, database, storage)", env.supabase.configured, "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY"],
    ["Stripe payments and Connect", env.stripe.configured, "STRIPE_SECRET_KEY, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"],
    ["Stripe webhooks", Boolean(env.stripe.webhookSecret), "STRIPE_WEBHOOK_SECRET, STRIPE_CONNECT_WEBHOOK_SECRET, STRIPE_ACCOUNTS_WEBHOOK_SECRET"],
    ["Email (Resend)", env.email.configured, "RESEND_API_KEY, EMAIL_FROM"],
    ["Web push", env.push.configured, "NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT"],
    ["Scheduled jobs", Boolean(env.cronSecret), "CRON_SECRET"],
  ] as const;
  return (
    <>
      <p className="text-sm text-muted">Status only. Keys are set as environment variables in the hosting dashboard, never here.{env.stripe.configured ? (env.stripe.liveMode ? " Stripe is in LIVE mode." : " Stripe is in test mode.") : ""}</p>
      <DataTable min={600} head={["Integration", "Status", "Environment variables"]} rows={items.map(([n, ok, vars]) => [n, <Badge key="s" tone={ok ? "success" : "warning"}>{ok ? "Connected" : "Not configured"}</Badge>, <span key="v" className="font-mono text-xs text-muted">{vars}</span>])} />
    </>
  );
}

async function Audit({ q }: { q: string }) {
  const rows = await sql<{ id: number; created_at: Date; action: string; entity_type: string; entity_id: string | null; actor: string | null; actor_role: string | null; after: unknown }[]>`
    select l.id, l.created_at, l.action, l.entity_type, l.entity_id, p.email as actor, l.actor_role, l.after from audit_logs l left join profiles p on p.id = l.actor_id
    where true ${q ? sql`and (l.action ilike ${"%" + q + "%"} or l.entity_type ilike ${"%" + q + "%"} or p.email ilike ${"%" + q + "%"})` : sql``}
    order by l.created_at desc limit 300`;
  return (
    <>
      <SearchBar q={q} placeholder="Action, entity or email" />
      <p className="text-sm text-muted">Append-only: the database rejects edits and deletes on this table.</p>
      <DataTable min={900} head={["When", "Who", "Action", "Entity", "Details"]} rows={rows.map((l) => [
        l.created_at.toLocaleString("en-IE"), l.actor ? `${l.actor}${l.actor_role ? ` (${l.actor_role.replace("_", " ")})` : ""}` : "system", <span key="a" className="font-mono text-xs">{l.action}</span>,
        `${l.entity_type}${l.entity_id ? ` ${l.entity_id.slice(0, 8)}` : ""}`, <span key="d" className="line-clamp-2 max-w-md font-mono text-xs text-muted">{l.after ? JSON.stringify(l.after).slice(0, 200) : ""}</span>,
      ])} />
    </>
  );
}
