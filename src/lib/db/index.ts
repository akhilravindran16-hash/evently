import "server-only";
import postgres from "postgres";

declare global {
  // eslint-disable-next-line no-var
  var __evSql: postgres.Sql | undefined;
}

function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    // Fail fast instead of hanging a request when the database can't be reached.
    connect_timeout: 10,
    // Supabase's transaction pooler (port 6543) does not support prepared statements.
    prepare: !/:6543\//.test(url),
    transform: { undefined: null },
    types: { bigint: postgres.BigInt },
    onnotice: () => {},
  });
}

/** Privileged server-side connection. Authorisation is enforced by callers. */
export const sql: postgres.Sql = globalThis.__evSql ?? (globalThis.__evSql = create());
export type Tx = postgres.TransactionSql;
export type Db = postgres.Sql | postgres.TransactionSql;
