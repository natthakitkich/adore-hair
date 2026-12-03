#!/usr/bin/env bash
# CI only. Never supply a production database, URL, or credentials.
set -euo pipefail
: "${PG_CONTAINER:?CI PostgreSQL container required}"
: "${RUNNER_TEMP:?CI temporary directory required}"
if [[ "${GITHUB_ACTIONS:-}" != true ]]; then
  echo "This drill requires the disposable GitHub Actions service." >&2
  exit 1
fi
pg() { docker exec -i "$PG_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
pg < integration/legacy-contract-fixture.sql
# Hold the shared lock after the first insert; assert that the competing path
# must wait and observes the committed booking rather than creating a duplicate.
race() {
  local day="$1" first="$2" second="$3"
  local a b pid ready=false
  a="{\"date\":\"$day\",\"time\":\"13:00:00\",\"stylist\":\"Bank\",\"name\":\"Fixture first\",\"gender\":\"male\",\"duration_minutes\":60,\"note\":\"[ADORE_BOOKING_EXTRA_V1]{}[/ADORE_BOOKING_EXTRA_V1]\"}"
  b="{\"date\":\"$day\",\"time\":\"13:30:00\",\"stylist\":\"Bank\",\"name\":\"Fixture second\",\"gender\":\"male\",\"duration_minutes\":60}"
  local first_expr second_expr
  if [[ "$first" == regular ]]; then
    first_expr="public.fixture_regular_booking('$a'::jsonb)"
    second_expr="public.adore_direct_special_v1('$b'::jsonb)->>'status'"
  else
    first_expr="public.adore_direct_special_v1('$a'::jsonb)->>'status'"
    second_expr="public.fixture_regular_booking('$b'::jsonb)"
  fi
  pg -Atc "SET application_name='adore-test-first'; BEGIN; SET LOCAL ROLE service_role; SELECT $first_expr; SELECT pg_sleep(3); COMMIT;" > "$RUNNER_TEMP/adore-race-first.txt" &
  pid=$!
  for i in $(seq 1 50); do
    if [[ "$(pg -Atc "SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid WHERE a.application_name='adore-test-first' AND l.locktype='advisory' AND l.granted AND l.classid=20260912 AND l.objid=1")" == 1 ]]; then ready=true; break; fi
    sleep 0.1
  done
  [[ "$ready" == true ]]
  pg -Atc "SET ROLE service_role; SELECT $second_expr;" > "$RUNNER_TEMP/adore-race-second.txt"
  wait "$pid"
  grep -qx 201 "$RUNNER_TEMP/adore-race-first.txt"
  grep -qx 409 "$RUNNER_TEMP/adore-race-second.txt"
  [[ "$(pg -Atc "SELECT count(*) FROM public.bookings WHERE date='$day'")" == 1 ]]
  echo "PASS mixed booking race: $first first, $second blocked"
}
race 2030-01-10 regular atomic
race 2030-01-11 atomic regular

# Recover synthetic backup rows into a separate, disposable database.
# This is a PostgreSQL backup drill, NOT a restore of real Google Drive files.
docker exec "$PG_CONTAINER" createdb -U postgres adore_fixture_restore
tables=(bookings booking_legacy closed_days public_closed_days online_requests adore_special_hours)
args=()
for table in "${tables[@]}"; do args+=("-t" "public.$table"); done
# The legacy six-table snapshot does not contain private audit schema/functions.
# A selective table dump does contain trigger DDL. Omit only this exact trigger
# from the isolated restore archive, while keeping all six tables, rows, indexes and constraints.
docker exec "$PG_CONTAINER" pg_dump -U postgres -Fc --no-owner --no-privileges "${args[@]}" postgres > "$RUNNER_TEMP/adore-fixture-backup.dump"
docker cp "$RUNNER_TEMP/adore-fixture-backup.dump" "$PG_CONTAINER:/tmp/adore-fixture-backup.dump"
docker exec "$PG_CONTAINER" pg_restore -l /tmp/adore-fixture-backup.dump > "$RUNNER_TEMP/adore-restore-toc.txt"
[[ "$(grep -cE ' TRIGGER public bookings adore_booking_audit_v1 [^ ]+$' "$RUNNER_TEMP/adore-restore-toc.txt")" == 1 ]]
sed -E '/ TRIGGER public bookings adore_booking_audit_v1 [^ ]+$/d' "$RUNNER_TEMP/adore-restore-toc.txt" > "$RUNNER_TEMP/adore-restore-filtered.txt"
docker cp "$RUNNER_TEMP/adore-restore-filtered.txt" "$PG_CONTAINER:/tmp/adore-restore-filtered.txt"
docker exec "$PG_CONTAINER" pg_restore -U postgres -d adore_fixture_restore --exit-on-error --no-owner --no-privileges -L /tmp/adore-restore-filtered.txt /tmp/adore-fixture-backup.dump
docker exec "$PG_CONTAINER" rm -f /tmp/adore-fixture-backup.dump /tmp/adore-restore-filtered.txt
echo "PASS six-table restore excludes only the new audit trigger dependency"
for table in "${tables[@]}"; do
  query="SELECT count(*) || ':' || md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb)::text) FROM public.$table t"
  before="$(pg -Atc "$query")"
  after="$(docker exec "$PG_CONTAINER" psql -U postgres -d adore_fixture_restore -v ON_ERROR_STOP=1 -Atc "$query")"
  [[ "$before" == "$after" ]]
  echo "PASS restored synthetic $table (count and all-row digest match)"
done
docker exec "$PG_CONTAINER" dropdb -U postgres adore_fixture_restore
rm -f "$RUNNER_TEMP/adore-fixture-backup.dump" "$RUNNER_TEMP/adore-restore-toc.txt" "$RUNNER_TEMP/adore-restore-filtered.txt" "$RUNNER_TEMP/adore-race-first.txt" "$RUNNER_TEMP/adore-race-second.txt"
