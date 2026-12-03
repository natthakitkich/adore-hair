import contextlib
import io
import json
import pathlib
import tempfile
import unittest
import importlib.util
import csv
import zipfile

p = pathlib.Path(__file__).with_name("private-backup-check.py")
spec = importlib.util.spec_from_file_location("audit", p)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

def sample():
    tables = {t: [] for t in audit.TABLES}
    tables["bookings"] = [{k: "private-fixture" for k in audit.TABLES["bookings"]}]
    tables["bookings"][0].update(id=1, date="2030-01-01", online_request_id=None)
    return tables

class BackupAudit(unittest.TestCase):
    def test_complete_snapshot_no_row_output(self):
        data = sample()
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "fixture.json"
            path.write_text(json.dumps({"tables": data, "count": 1}))
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                audit.verify(audit.read_json(path))
            self.assertIn("PASS local structural audit", out.getvalue())
            self.assertNotIn("private-fixture", out.getvalue())
    def test_missing_table_duplicate_and_broken_link(self):
        data = sample()
        del data["closed_days"]
        with self.assertRaises(audit.AuditError):
            audit.verify(data)
        data = sample()
        data["bookings"].append(dict(data["bookings"][0]))
        with self.assertRaises(audit.AuditError):
            audit.verify(data)
        data = sample()
        data["bookings"][0]["online_request_id"] = "not-present"
        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(audit.AuditError):
                audit.verify(data)
    def test_complete_csv_zip_and_mixed_snapshots(self):
        data = sample()
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "fixture.zip"
            with zipfile.ZipFile(path, "w") as z:
                for table, columns in audit.TABLES.items():
                    buf = io.StringIO()
                    w = csv.DictWriter(buf, fieldnames=columns, extrasaction="ignore")
                    w.writeheader()
                    w.writerows(data[table])
                    z.writestr(f"adore-{table}_2030-01-01.csv", buf.getvalue())
                z.writestr("adore-bookings_2030-01-02.csv", "id,date\n1,2030-01-02\n")
            with contextlib.redirect_stdout(io.StringIO()):
                audit.verify(audit.load_csv(path, None))
                with self.assertRaises(audit.AuditError):
                    audit.load_csv(path, "2030-01-02")
    def test_v3_contract_and_no_silent_downgrade(self):
        data = {k: v for k, v in sample().items() if k in audit.V3_TABLES}
        del data["bookings"][0]["online_request_id"]
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / "fixture.json"
            p.write_text(json.dumps({"schema_version": 3, "count": 1, "tables": data}))
            with contextlib.redirect_stdout(io.StringIO()):
                audit.verify(audit.read_json(p, 3), 3)
            with self.assertRaises(audit.AuditError):
                audit.read_json(p)
            with self.assertRaises(audit.AuditError):
                audit.verify(data)
            data["bookings"][0]["online_request_id"] = None
            with self.assertRaises(audit.AuditError):
                audit.verify(data, 3)
            del data["bookings"][0]["online_request_id"]
            data["online_requests"] = []
            with self.assertRaises(audit.AuditError):
                audit.verify(data, 3)
            p.write_text(json.dumps({"tables": data, "count": 1}))
            with self.assertRaises(audit.AuditError):
                audit.read_json(p, 3)

    def test_v3_csv_groups(self):
        data = {k: v for k, v in sample().items() if k in audit.V3_TABLES}
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "fixture.zip"
            with zipfile.ZipFile(path, "w") as z:
                for table, columns in audit.V3_TABLES.items():
                    buf = io.StringIO()
                    w = csv.DictWriter(buf, fieldnames=columns, extrasaction="ignore")
                    w.writeheader()
                    w.writerows(data[table])
                    z.writestr(f"adore-{table}_2030-01-01.csv", buf.getvalue())
            with contextlib.redirect_stdout(io.StringIO()):
                audit.verify(audit.load_csv(path, None, 3), 3)
                with self.assertRaises(audit.AuditError):
                    audit.load_csv(path, None)

    def test_unchanged_is_not_backup(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / "empty.json"
            p.write_text('{"unchanged": true, "count": 1}')
            with self.assertRaises(audit.AuditError):
                audit.read_json(p)

if __name__ == "__main__":
    unittest.main()
