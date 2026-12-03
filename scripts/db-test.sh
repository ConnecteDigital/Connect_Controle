#!/usr/bin/env bash
# Sobe um Postgres local descartável que imita o Supabase (schema auth,
# auth.uid(), roles anon/authenticated/service_role), aplica a migration,
# o seed e roda os testes de supabase/tests/*.sql.
#
# Uso: npm run db:test      (precisa do PostgreSQL 16 instalado)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PORT="${PGPORT_TEST:-54329}"
DATA="$(mktemp -d)"
RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  id -u pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$DATA"
  RUN_AS=(runuser -u pgtest --)
fi

cleanup() { "${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT

"${RUN_AS[@]}" "$PGBIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=''" -l "$DATA/log" start >/dev/null

PSQL=(psql -h /tmp -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" <<'SQL'
-- ---- imitação mínima do Supabase -------------------------------------
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
-- storage (só o que as migrations usam)
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant usage on schema storage to anon, authenticated;
SQL

echo "→ migration"
for f in "$ROOT"/supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
echo "→ seed"
for f in "$ROOT"/supabase/seed/*.sql; do "${PSQL[@]}" -f "$f"; done
echo "→ testes"
for f in "$ROOT"/supabase/tests/${DB_TESTS:-*}.sql; do
  echo "   $(basename "$f")"
  "${PSQL[@]}" -o /dev/null -f "$f"
done
if [ -n "${IMPORT_SQL:-}" ]; then
  echo "→ importação: $IMPORT_SQL"
  "${PSQL[@]}" -o /dev/null -f "$IMPORT_SQL"
  "${PSQL[@]}" -f "$ROOT/scripts/conferir_importacao.sql"
fi
echo "✔ banco OK"
