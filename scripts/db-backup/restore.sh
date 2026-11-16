#!/bin/sh
# Restores a Tengo Lugar backup (pg_dump custom format, decrypted) into an
# EMPTY Postgres 17 database, then prints row counts to compare.
# Usage: TARGET_URL=postgres://... sh scripts/db-backup/restore.sh db.dump
# Needs psql and pg_restore 17+ (or run it inside the postgres:17 image).
set -eu

dump="${1:?usage: restore.sh <file.dump>}"
: "${TARGET_URL:?TARGET_URL is not set}"

# Never restore over data.
tables=$(psql "$TARGET_URL" -tA -c "select count(*) from pg_tables where schemaname = 'public'")
if [ "$tables" != "0" ]; then
  echo "refusing: the target already has $tables tables in public (it must be empty)" >&2
  exit 1
fi

# The dump holds the public and drizzle schemas only, not extensions:
# btree_gist (booking overlap constraint) must exist first. Production has it
# in public; on a new Supabase project Supabase puts it in extensions.
psql "$TARGET_URL" -q -v ON_ERROR_STOP=1 \
  -c "create schema if not exists extensions" \
  -c "create extension if not exists btree_gist schema extensions"

# Every database already has the public schema (with the provider's grants):
# skip the dump's CREATE SCHEMA public instead of dropping it.
list=$(mktemp)
pg_restore --list "$dump" | grep -v -e ' SCHEMA - public ' -e ' COMMENT - SCHEMA public ' >"$list"
pg_restore --no-owner --no-privileges --exit-on-error --use-list="$list" --dbname="$TARGET_URL" "$dump"
rm -f "$list"

psql "$TARGET_URL" -tA \
  -c "select 'migrations: ' || count(*) from drizzle.__drizzle_migrations" \
  -c "select 'accounts: ' || count(*) from account" \
  -c "select 'bookings: ' || count(*) from booking" \
  -c "select 'overlap constraint: ' || count(*) from pg_constraint where conname = 'booking_no_overlap'"
