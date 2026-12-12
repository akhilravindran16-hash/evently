import "server-only";

/** Server configuration. Optional integrations report themselves as not configured instead of faking success. */
export const env = {
  get appUrl() {
    return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get databaseUrl() {
    const v = process.env.DATABASE_URL;
    if (!v) throw new Error("DATABASE_URL is not set");
    return v;
  },
  get appSecret() {
    const v = process.env.APP_SECRET;
    if (!v || v.length < 32) throw new Error("APP_SECRET must be set to at least 32 characters");
    return v;
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  supabase: {
    get url() { return process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""; },
    get anonKey() { return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""; },
    get serviceRoleKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""; },
    get configured() { return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY); },
  },
  stripe: {
    get secretKey() { return process.env.STRIPE_SECRET_KEY ?? ""; },
    get publishableKey() { return process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""; },
    get webhookSecret() { return process.env.STRIPE_WEBHOOK_SECRET ?? ""; },
    get connectWebhookSecret() { return process.env.STRIPE_CONNECT_WEBHOOK_SECRET ?? ""; },
    get configured() { return Boolean(process.env.STRIPE_SECRET_KEY && process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY); },
    get liveMode() { return (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_"); },
  },
  email: {
    get resendApiKey() { return process.env.RESEND_API_KEY ?? ""; },
    get from() { return process.env.EMAIL_FROM ?? "TIVIO.ie <tickets@example.com>"; },
    get configured() { return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM); },
  },
  push: {
    get publicKey() { return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""; },
    get privateKey() { return process.env.VAPID_PRIVATE_KEY ?? ""; },
    get subject() { return process.env.VAPID_SUBJECT ?? "mailto:support@example.com"; },
    get configured() { return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY); },
  },
  get cronSecret() { return process.env.CRON_SECRET ?? ""; },
  /** Email-only sign-in for local development when Supabase is not configured. Never in production. */
  get devAuthEnabled() {
    return process.env.ALLOW_DEV_AUTH === "true" && process.env.NODE_ENV !== "production" && !this.supabase.configured;
  },
};
