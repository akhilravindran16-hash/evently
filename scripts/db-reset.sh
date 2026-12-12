#!/usr/bin/env bash
# Recreate a LOCAL database: Supabase shim + migrations (+ seed unless --no-seed).
# Usage: scripts/db-reset.sh [dbname] [--no-seed]
set -euo pipefail
DB="${1:-evently}"
HOST="${PGHOST:-localhost}"; PORT="${PGPORT:-54322}"; USER="${PGUSER:-postgres}"
case "$HOST" in localhost|127.0.0.1) ;; *) echo "Refusing to reset non-local host $HOST" >&2; exit 1;; esac
P="psql -v ON_ERROR_STOP=1 -q -h $HOST -p $PORT -U $USER"
$P -d postgres -c "drop database if exists \"$DB\" with (force)" -c "create database \"$DB\""
$P -d "$DB" -c "create extension if not exists pgcrypto"
$P -d "$DB" -f "$(dirname "$0")/local/supabase-shim.sql"
for f in "$(dirname "$0")"/../supabase/migrations/*.sql; do $P -d "$DB" -f "$f"; done
if [[ "${2:-}" != "--no-seed" ]]; then $P -d "$DB" -f "$(dirname "$0")/../supabase/seed.sql"; fi
echo "Database $DB ready."
