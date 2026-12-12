#!/usr/bin/env node
// Apply supabase/migrations/*.sql and supabase/seed.sql once each, in order.
// Runs before `next build` on Vercel production deploys, so the database
// schema always matches the code being deployed. Safe to run repeatedly.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
const env = process.env.VERCEL_ENV;
if (env && env !== "production") { console.log(`[migrate] skipped for ${env} build`); process.exit(0); }
if (!url) { console.log("[migrate] DATABASE_URL not set, skipping"); process.exit(0); }

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "supabase/migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => [f, path.join(dir, f)]);
files.push(["seed.sql", path.join(root, "supabase/seed.sql")]);

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  const [{ exists }] = await sql`select to_regclass('public.schema_migrations') is not null as exists`;
  if (!exists) {
    await sql`create table public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    await sql`alter table public.schema_migrations enable row level security`;
  }
  const done = new Set((await sql`select name from public.schema_migrations`).map((r) => r.name));
  for (const [name, file] of files) {
    if (done.has(name)) continue;
    console.log(`[migrate] applying ${name}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(file, "utf8"));
      await tx`insert into public.schema_migrations (name) values (${name})`;
    });
  }
  console.log("[migrate] up to date");
} finally {
  await sql.end();
}
