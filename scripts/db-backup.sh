#!/bin/bash
# Saves the whole database to one file and checks that the file can be read.
#   BACKUP_DATABASE_URL  postgresql://user:password@host/database?sslmode=require   (Neon: the direct address, not -pooler)
#   BACKUP_DIR           where the file goes (default: the folder "backups", which Git ignores)
# The file holds personal data: keep it private.
set -euo pipefail
command -v pg_dump >/dev/null || PATH="$PATH:/c/Program Files/PostgreSQL/17/bin"
: "${BACKUP_DATABASE_URL:?set BACKUP_DATABASE_URL first}"
case "$BACKUP_DATABASE_URL" in *-pooler.*) echo "Use Neon's direct address (without -pooler)." >&2; exit 1 ;; esac

dir="${BACKUP_DIR:-backups}"
name="deskdusk-$(date -u +%Y-%m-%dT%H%M%SZ).dump"
mkdir -p "$dir"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

pg_dump --format=custom --no-owner --no-privileges --file="$work/$name" "$BACKUP_DATABASE_URL"
# an unreadable or empty backup must fail here, not on the day it is needed
pg_restore --list "$work/$name" > "$work/contents"
grep -q "TABLE DATA public wallet_transactions" "$work/contents" || { echo "The backup has no ledger in it." >&2; exit 1; }
cp "$work/$name" "$dir/$name.part"
mv "$dir/$name.part" "$dir/$name"
echo "Saved $dir/$name ($(wc -c < "$dir/$name" | tr -d ' ') bytes)"
