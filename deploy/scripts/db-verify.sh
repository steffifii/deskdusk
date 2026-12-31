#!/bin/bash
# Checks that the money in a database adds up. Only reads.
#   DATABASE_URL_TO_CHECK  postgresql://user:password@host/database?sslmode=require
set -euo pipefail
command -v psql >/dev/null || PATH="$PATH:/c/Program Files/PostgreSQL/17/bin"
: "${DATABASE_URL_TO_CHECK:?set DATABASE_URL_TO_CHECK first}"
here="$(dirname "$0")"

problems="$(psql "$DATABASE_URL_TO_CHECK" -XAt -v ON_ERROR_STOP=1 < "$here/db-verify.sql" | tr -d '\r')"
psql "$DATABASE_URL_TO_CHECK" -X -v ON_ERROR_STOP=1 -c "
  SELECT (SELECT count(*) FROM users) AS people, (SELECT count(*) FROM bookings) AS bookings,
         (SELECT count(*) FROM wallet_transactions) AS ledger_rows, (SELECT sum(balance_cents) FROM wallets) AS all_wallets_cents,
         (SELECT max(created_at) FROM wallet_transactions) AS last_ledger_row"
if [ -n "$problems" ]; then
  echo "PROBLEMS FOUND:"
  echo "$problems"
  exit 1
fi
echo "Everything adds up."
