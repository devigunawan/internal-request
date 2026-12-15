#!/usr/bin/env bash
# Uji skema + skenario alur penuh di PostgreSQL lokal (stub auth Supabase).
# Pakai: PGHOST=/tmp/pg PGPORT=5544 PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
psql -q -d postgres -c 'drop database if exists irtest' -c 'create database irtest'
psql -q -v ON_ERROR_STOP=1 -d irtest -f stub.sql -f ../migrations/20261215000001_init.sql -f ../migrations/20261215000004_fix_ir_read_policy.sql
psql -q -d irtest -f scenario.sql
