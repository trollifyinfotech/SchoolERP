#!/usr/bin/env bash
# Runs every automated test. Requires: Postgres server access for SQL tests, Node 22+, Playwright (for UI tests).
set -e; cd "$(dirname "$0")/.."
echo "== Razorpay logic"; node --experimental-strip-types --no-warnings tests/razorpay_logic.test.mjs | tail -1
echo "== Cloud UI";       node tests/ui/cloud_ui.test.js | tail -1
echo "== Admin UI";       node tests/ui/admin_ui.test.js | tail -1
echo "SQL tests: bash tests/run_sql.sh && psql saas_test -f tests/10_sql_tests.sql | grep -E 'PASS|FAIL'"
