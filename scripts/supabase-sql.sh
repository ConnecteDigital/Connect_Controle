#!/usr/bin/env bash
# Roda um arquivo .sql no projeto Supabase pela Management API.
# Uso: SUPABASE_REF=xxxx bash scripts/supabase-sql.sh arquivo.sql
# Token: header Authorization (no ambiente cloud é injetado pelo proxy;
# localmente exporte SUPABASE_ACCESS_TOKEN).
set -euo pipefail
: "${SUPABASE_REF:?defina SUPABASE_REF}"
python3 -c 'import json,sys; print(json.dumps({"query": open(sys.argv[1], encoding="utf-8").read()}))' "$1" \
  | curl -sS --fail-with-body -X POST "https://api.supabase.com/v1/projects/$SUPABASE_REF/database/query" \
      -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN:-proxy-injected}" \
      -H 'Content-Type: application/json' --data-binary @-
echo
