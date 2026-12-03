#!/usr/bin/env bash
# CI-only actual JSON backup RPC -> typed restore, no customer data.
set -euo pipefail
: "${PG_CONTAINER:?CI PostgreSQL container required}"
: "${RUNNER_TEMP:?CI temporary directory required}"
[[ "${GITHUB_ACTIONS:-}" == true ]] || exit 1
tmp="$(mktemp -d "$RUNNER_TEMP/adore-v3-XXXXXX")"
restore=adore_fixture_restore_v3
pg() { docker exec -i "$PG_CONTAINER" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
target() { docker exec -i "$PG_CONTAINER" psql -X -U postgres -d "$restore" -v ON_ERROR_STOP=1 "$@"; }
cleanup() {
  docker exec "$PG_CONTAINER" dropdb -U postgres --if-exists "$restore" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT
pg -Atc "SET ROLE service_role; SELECT public.adore_emergency_snapshot_v3(repeat('a',64),NULL);" | tail -n 1 > "$tmp/backup.json"
python3 integration/private-backup-check.py "$tmp/backup.json" --version 3
docker exec "$PG_CONTAINER" createdb -U postgres "$restore"
# Schema only, omit audit trigger dependency; remove the retired column in the disposable restore DB.
docker exec "$PG_CONTAINER" pg_dump -U postgres -s -Fc --no-owner --no-privileges -t public.bookings -t public.closed_days -t public.adore_special_hours postgres > "$tmp/schema.dump"
docker exec -i "$PG_CONTAINER" sh -c 'cat > /tmp/adore-v3-schema.dump' < "$tmp/schema.dump"
docker exec "$PG_CONTAINER" pg_restore -l /tmp/adore-v3-schema.dump > "$tmp/toc.txt"
[[ "$(grep -cE ' TRIGGER public bookings adore_booking_audit_v1 [^ ]+$' "$tmp/toc.txt")" == 1 ]]
sed -E '/ TRIGGER public bookings adore_booking_audit_v1 [^ ]+$/d' "$tmp/toc.txt" > "$tmp/filtered.txt"
docker exec -i "$PG_CONTAINER" sh -c 'cat > /tmp/adore-v3-filtered.txt' < "$tmp/filtered.txt"
docker exec "$PG_CONTAINER" pg_restore -U postgres -d "$restore" --exit-on-error --no-owner --no-privileges -L /tmp/adore-v3-filtered.txt /tmp/adore-v3-schema.dump
docker exec "$PG_CONTAINER" rm -f /tmp/adore-v3-schema.dump /tmp/adore-v3-filtered.txt
target -c "ALTER TABLE public.bookings DROP COLUMN online_request_id;"
# Base64 transport only, avoiding interpolated raw JSON or shell quoting.
python3 - "$tmp/backup.json" <<'PY' | target
import base64, json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))["tables"]
print("BEGIN;")
for table in ("bookings", "closed_days", "adore_special_hours"):
    payload = base64.b64encode(json.dumps(data[table], ensure_ascii=False).encode()).decode()
    print(f"INSERT INTO public.{table} SELECT * FROM jsonb_populate_recordset(NULL::public.{table},convert_from(decode('{payload}','base64'),'UTF8')::jsonb);")
print("SELECT setval(pg_get_serial_sequence('public.bookings','id'),coalesce((SELECT max(id) FROM public.bookings),1),EXISTS(SELECT 1 FROM public.bookings));")
print("COMMIT;")
PY
for table in bookings closed_days adore_special_hours; do
  # In the source only, remove the retired link field to match the actual V3 projection.
  expr="to_jsonb(t)"
  [[ "$table" != bookings ]] || expr="to_jsonb(t)-'online_request_id'"
  before="$(pg -Atc "SELECT count(*)||':'||md5(coalesce(jsonb_agg($expr ORDER BY ($expr)::text),'[]'::jsonb)::text) FROM public.$table t")"
  after="$(target -Atc "SELECT count(*)||':'||md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb)::text) FROM public.$table t")"
  [[ "$before" == "$after" ]]
  echo "PASS V3 JSON typed restore $table count and row digest"
done
[[ "$(target -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")" == 3 ]]
[[ "$(target -Atc "SELECT nextval(pg_get_serial_sequence('public.bookings','id')) > coalesce(max(id),0) FROM public.bookings")" == t ]]
echo "PASS V3 JSON recovery: exactly three tables, no retired link, identity sequence safe"
