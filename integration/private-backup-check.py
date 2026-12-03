#!/usr/bin/env python3
"""Offline, read-only audit. Print counts and checks only; never print row contents."""
import argparse
import csv
import datetime as dt
import io
import json
import pathlib
import re
import sys
import zipfile

TABLES = {
    "bookings": ("id", "date", "time", "stylist", "name", "phone", "gender",
                 "service", "note", "duration_minutes", "is_special"),
    "booking_legacy": ("id", "date"),
    "closed_days": ("id", "date"),
    "public_closed_days": ("date",),
    "online_requests": ("id", "date", "time", "stylist", "customer_name",
                        "phone", "duration_minutes", "status"),
    "adore_special_hours": ("id", "date", "stylist", "kind", "start_min", "end_min"),
}
V3_TABLES = {k: TABLES[k] for k in ("bookings", "closed_days", "adore_special_hours")}
# Explicit mode is required for V3: a truncated V2 snapshot must not pass as V3.
PATTERN = re.compile(r"^adore-(" + "|".join(TABLES) + r")_(.+)\.csv$", re.I)
MAX_BYTES = 50 * 1024 * 1024

class AuditError(Exception):
    pass

def read_json(path, version=2):
    if path.stat().st_size > MAX_BYTES:
        raise AuditError("JSON exceeds 50 MB local safety limit")
    with path.open(encoding="utf-8-sig") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise AuditError("expected JSON object")
    if data.get("unchanged") is True and "tables" not in data:
        raise AuditError("unchanged response is not a complete backup")
    if version == 3 and (data.get("schema_version") != 3 or "tables" not in data or "count" not in data):
        raise AuditError("V3 requires a complete versioned snapshot envelope")
    if version == 2 and data.get("schema_version", 2) != 2:
        raise AuditError("snapshot version mismatch")
    tables = data.get("tables", data)
    if not isinstance(tables, dict):
        raise AuditError("invalid tables object")
    if "count" in data and "tables" in data:
        if type(data["count"]) is not int or not isinstance(tables.get("bookings"), list) or data["count"] != len(tables["bookings"]):
            raise AuditError("snapshot booking count does not match")
    return tables

def parse_csv(raw):
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""))
    if not reader.fieldnames or len(reader.fieldnames) != len(set(reader.fieldnames)):
        raise AuditError("CSV headers missing or duplicated")
    rows = list(reader)
    if any(None in r or any(v is None for v in r.values()) for r in rows):
        raise AuditError("CSV row width differs from header")
    return rows, set(reader.fieldnames)

def choose_csv(files, snapshot, version=2):
    expected = V3_TABLES if version == 3 else TABLES
    groups = {}
    for name, reader in files:
        match = PATTERN.fullmatch(pathlib.PurePosixPath(name).name)
        if match:
            table, suffix = match.groups()
            groups.setdefault(suffix, {}).setdefault(table.lower(), []).append(reader)
    if not groups:
        raise AuditError("no recognized adore-TABLE_SUFFIX.csv files")
    complete = {s: g for s, g in groups.items()
                if set(g) == set(expected) and all(len(v) == 1 for v in g.values())}
    print("CSV snapshot groups:", len(groups), "| complete, unambiguous:", len(complete))
    if snapshot is not None:
        if snapshot not in complete:
            raise AuditError("requested suffix is not a complete expected table group")
        group = complete[snapshot]
    elif len(complete) == 1:
        group = next(iter(complete.values()))
    else:
        raise AuditError("select one dated group in a separate local folder; do not mix dates")
    result = {}
    for table, items in group.items():
        rows, headers = parse_csv(items[0]())
        if not set(expected[table]).issubset(headers):
            raise AuditError(table + ": missing required CSV columns")
        result[table] = rows
    return result

def load_csv(path, snapshot, version=2):
    if path.is_dir():
        def read_file(p):
            if p.stat().st_size > MAX_BYTES:
                raise AuditError("CSV exceeds 50 MB safety limit")
            return p.read_bytes()
        files = [(p.name, lambda p=p: read_file(p))
                 for p in path.rglob("*.csv") if p.is_file() and not p.is_symlink()]
        return choose_csv(files, snapshot, version)
    with zipfile.ZipFile(path) as archive:
        def read_member(info):
            if info.file_size > MAX_BYTES:
                raise AuditError("CSV exceeds 50 MB safety limit")
            return archive.read(info)
        files = [(i.filename, lambda i=i: read_member(i))
                 for i in archive.infolist() if not i.is_dir()]
        return choose_csv(files, snapshot, version)

def verify(tables, version=2):
    expected = V3_TABLES if version == 3 else TABLES
    if set(tables) != set(expected):
        raise AuditError('unexpected or missing table names')
    counts = {}
    keys = {}
    for table, required in expected.items():
        rows = tables.get(table)
        if not isinstance(rows, list):
            raise AuditError(table + ": missing or not a row array")
        key = "date" if table == "public_closed_days" else "id"
        seen = set()
        for row in rows:
            if not isinstance(row, dict) or not set(required).issubset(row):
                raise AuditError(table + ": missing required fields")
            if version == 3 and table == "bookings" and "online_request_id" in row:
                raise AuditError("V3 contains retired booking link column")
            pk = row[key]
            if pk is None or isinstance(pk, (dict, list, bool)) or not str(pk).strip():
                raise AuditError(table + ": invalid primary key")
            pk = str(pk)
            if pk in seen:
                raise AuditError(table + ": duplicate primary key")
            seen.add(pk)
            try:
                dt.date.fromisoformat(str(row["date"]))
            except ValueError:
                raise AuditError(table + ": invalid date") from None
        counts[table] = len(rows)
        keys[table] = seen
    missing_links = (sum(1 for row in tables["bookings"]
                        if row.get("online_request_id") not in (None, "")
                        and str(row["online_request_id"]) not in keys["online_requests"])
                     if version == 2 else 0)
    for table, count in counts.items():
        print(f"{table}: {count} rows | required fields, keys, dates OK")
    if version == 2:
        print("Linked bookings without matching request:", missing_links)
        if missing_links:
            raise AuditError("historical booking links require review")
    print("PASS local structural audit of " + ("three V3 tables" if version == 3 else "six tables"))
    print("Not a restore test or proof of matching current production; no customer rows printed.")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", type=pathlib.Path, help="complete JSON, ZIP of CSVs, or CSV folder")
    parser.add_argument("--snapshot", help="exact common CSV filename suffix; omit for a single complete group")
    parser.add_argument("--version", type=int, choices=(2, 3), default=2, help="explicit snapshot contract, default legacy V2")
    args = parser.parse_args()
    try:
        if args.backup.is_file() and args.backup.suffix.lower() == ".json":
            tables = read_json(args.backup, args.version)
        elif args.backup.is_dir() or args.backup.suffix.lower() == ".zip":
            tables = load_csv(args.backup, args.snapshot, args.version)
        else:
            raise AuditError("use a complete JSON, ZIP or folder of CSV files")
        verify(tables, args.version)
        return 0
    except AuditError as error:
        print("CHECK FAILED:", str(error), file=sys.stderr)
    except (OSError, ValueError, UnicodeError, zipfile.BadZipFile, csv.Error, TypeError):
        # Exception messages may include file paths or row data. Suppress them.
        print("CHECK FAILED: cannot parse or access backup safely", file=sys.stderr)
    return 1

if __name__ == "__main__":
    sys.exit(main())
