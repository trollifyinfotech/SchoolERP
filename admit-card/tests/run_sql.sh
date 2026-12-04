#!/bin/bash
# usage: run_sql.sh  -> recreates test DB and applies stub + migrations
set -e
P="psql -h /tmp -p 5544 -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists saas_test" -c "create database saas_test" >/dev/null
for f in "$(dirname "$0")/00_supabase_stub.sql" "$(dirname "$0")"/../supabase/migrations/000*.sql; do echo ">> $f"; $P -d saas_test -f "$f"; done
