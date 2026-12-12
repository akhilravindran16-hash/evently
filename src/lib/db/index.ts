import "server-only";
import postgres from "postgres";

declare global {
  // eslint-disable-next-line no-var
  var __evSql: postgres.Sql | undefined;
}

/**
 * Supabase's shared pooler serves session mode on 5432 and transaction mode on
 * 6543. postgres.js pipelines queries on a connection once all connections are
 * busy, and pipelined queries stall indefinitely in transaction mode. Pages
 * that run many queries in parallel would hang, so a 6543 pooler URL is moved
 * to session mode unless DATABASE_TRANSACTION_POOLER=true.
 */
export function resolveDatabaseUrl(raw: string) {
  try {
    const u = new URL(raw);
    if (u.hostname.endsWith("pooler.supabase.com") && u.port === "6543" && process.env.DATABASE_TRANSACTION_POOLER !== "true") u.port = "5432";
    return u.toString();
  } catch {
    return raw;
  }
}

function create() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is not set");
  const url = resolveDatabaseUrl(raw);
  const transactionMode = /:6543\//.test(url);
  return postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    // Fail fast instead of hanging a request when the database can't be reached.
    connect_timeout: 10,
    // Transaction pooling does not support prepared statements.
    prepare: !transactionMode,
    transform: { undefined: null },
    types: { bigint: postgres.BigInt },
    onnotice: () => {},
  });
}

/** Privileged server-side connection. Authorisation is enforced by callers. */
export const sql: postgres.Sql = globalThis.__evSql ?? (globalThis.__evSql = create());
export type Tx = postgres.TransactionSql;
export type Db = postgres.Sql | postgres.TransactionSql;
