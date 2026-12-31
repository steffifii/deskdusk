#!/bin/bash
# Puts a backup into a NEW, EMPTY database. It refuses a database that already has tables in it.
#   RESTORE_DATABASE_URL  postgresql://user:password@host/new-database?sslmode=require
#   usage: db-restore.sh backups/deskdusk-....dump
set -euo pipefail
command -v pg_restore >/dev/null || PATH="$PATH:/c/Program Files/PostgreSQL/17/bin"
: "${RESTORE_DATABASE_URL:?set RESTORE_DATABASE_URL first}"
file="${1:?which backup file?}"

tables="$(psql "$RESTORE_DATABASE_URL" -XAtc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
[ "$tables" = 0 ] || { echo "This database already has $tables tables. Restore into a new, empty one." >&2; exit 1; }
# all or nothing
pg_restore --dbname="$RESTORE_DATABASE_URL" --no-owner --no-privileges --no-comments --exit-on-error --single-transaction "$file"
echo "Restored. Checking it:"
DATABASE_URL_TO_CHECK="$RESTORE_DATABASE_URL" bash "$(dirname "$0")/db-verify.sh"
