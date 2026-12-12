import "server-only";
import { sql } from "@/lib/db";

/**
 * Fixed-window rate limiter backed by Postgres so it holds across serverless
 * instances. Returns false when the caller should be rejected.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [row] = await sql<{ tokens: number }[]>`
    insert into rate_limits (bucket, tokens, reset_at)
    values (${bucket}, 1, now() + make_interval(secs => ${windowSeconds}))
    on conflict (bucket) do update set
      tokens = case when rate_limits.reset_at < now() then 1 else rate_limits.tokens + 1 end,
      reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
    returning tokens`;
  return row.tokens <= limit;
}
