# Private release validation — operator handoff

Release status: HOLD. CI is green for db64db3, but the real Drive folder still returns 404 through the connected account. No changes to live database, hosting or credentials authorized.

## Local backup audit (read only, no upload)
Download one complete backup JSON or a ZIP/folder containing one complete same-suffix CSV snapshot privately from the existing Google Drive folder. The JSON formats supported are the full snapshot response (tables object) or a direct map of six table arrays. CSV recognition assumes adore-TABLE_SUFFIX.csv naming; actual naming/encoding not yet verified. If multiple full CSV groups are present, isolate one dated group; never mix snapshots. An unchanged JSON response without tables is not a backup.

Run from the development checkout or download the standalone Python file:
```
python3 integration/private-backup-check.py "/path/to/private/backup.zip"
```
It runs entirely offline with Python standard library, reads only, prints counts/check status (not names, phones, notes, IDs or secret values). Do not upload the file to public GitHub, chat, or CI. Share only aggregate output. It checks required columns, date format, unique keys and historical links; it does not verify all SQL constraints or the exact source fingerprint, and cannot prove current source equality or restore capability.

## Private original SQL validation
The previous CI uses a model of the regular booking function, not the exact deployed original. Export only definitions (no rows, secrets, or backup credential table) through the Supabase SQL Editor using a SELECT of pg_get_functiondef for adore_busy, adore_command and adore_owner_command, and keep the resulting SQL file outside the repository. Do not run any of these definitions against production. Use a private local PostgreSQL 17/Supabase stack, with synthetic schema and data from integration/postgres-fixture.sql and the legacy table definitions in integration/legacy-contract-fixture.sql. Install the exact definitions in dependency order (busy, command, owner_command), restrict EXECUTE to service_role, then apply the two reviewed additive proposals only to the disposable database. Test normal create/update/delete, closures and special hours, historical links, duplicate conflicts, concurrent regular/direct booking, retained grants and retired owner-entry actions. This environment must have no production URL or credentials. Docker/PostgreSQL are unavailable in the current assistant runtime; this exact test has not been run. Do not send private definitions into a public CI job.

## Release hold
Before any real rollout: real backup structure/restore validation in private staging; exact old RPC verification; verify runtime/security patch choice; confirm actual ingress topology or leave proxy trust disabled; obtain explicit approval. Keep main, auto-deploy, environment and production SQL unchanged. No new paid resources.
