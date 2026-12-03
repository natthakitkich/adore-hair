# Pre-production checklist and rollback (review only)

**Do not deploy, merge, or execute SQL on production without explicit authorization.**

Read-only production preflight: 340 bookings, 0 pending online requests. Neither proposed RPC nor private PIN schema exists. Service role has SELECT on all four booking tables, INSERT on bookings and USAGE on its sequence. Original RPCs use the same transaction lock. CI fixture reconstructs the four tables' columns, constraints, indexes and relevant grants from metadata, with synthetic data only. It is not a full Supabase staging clone, and does not exercise actual PostgREST configuration or all existing RPCs.

## Required external checks
- Verify Google Apps Script destination, last successful snapshot, scheduled trigger, and restore into an isolated database; no customer data in repository or logs. Check existing 60-day retention; keep it unchanged.
- Identify actual Render service, deploy branch, auto-deploy setting, HTTPS custom domain, APP_URL, proxy topology and rollback image/commit. Do not copy secret values to chat. Keep default Express trust proxy off until trusted hop topology verified.
- Verify staging Supabase credentials are isolated and new RPCs exposed only to service_role. Verify no production customer rows used. Check any external LINE integrations; application blocks public endpoints but external provider settings are not verified.
- CI resolves and audits production dependencies. Review results and commit generated lockfile; use npm ci for approved deployments. Do not automatically run npm audit fix --force.
- Render currently uses main with on-commit auto-deploy, npm install / npm start, one Starter instance in Singapore, TCP health check; live commit 2931743, deploy dep-dbm1f5bncjis738mlgjg (read-only audit 2026-12-03). Do not change Render without approval. Candidate /health is a lightweight liveness check, not a database-readiness probe. Set HTTP health path only after candidate is live and verified.

## Proposed rollout order (requires later approval)
1. Record current deployed commit/config metadata, verify encrypted backup and actual isolated restore. Freeze competing deploys and agree a maintenance window.
2. In staging only, install reviewed additive SQL files; validate privileges and calls via real PostgREST; run old/new app against staging.
3. After separate production approval, create only new SQL objects; no changes to existing records, tables, RPCs or cron. Verify RPC presence and privileges. Old main should remain compatible.
4. Deploy reviewed candidate with password mode (OWNER_PIN unset) and ATOMIC_SPECIAL_BOOKING unset; verify owner login/read/calendar/create/edit/closure using approved test records, then remove only test records through normal owner actions if authorized.
5. Enable ATOMIC_SPECIAL_BOOKING=true after RPC verification; test known safe workflow. Never automatically retry a failed write.
6. Enable OWNER_PIN only after durable counter RPC verified and owner chooses a non-obvious PIN privately. OWNER_PASSWORD remains configured. Changing PIN does not revoke signed sessions; credential rotation and session invalidation are separate approved actions.

## Rollback
- Disable ATOMIC_SPECIAL_BOOKING and remove OWNER_PIN, restart to restore password mode and legacy direct booking path. Disable atomic path if SQL compatibility fails.
- If candidate itself fails, redeploy recorded known-good image/commit. Preserve the existing APP_URL, SESSION_SECRET and database credentials. Do not roll back data or delete new SQL objects. New RPCs and counter table are additive and may remain inactive.
- If uncertain whether a write committed, inspect the booking list before retrying. Do not restore an old snapshot over live bookings. Any actual data restoration needs separate approval and reconciliation of records added since the snapshot.
- Do not claim production readiness solely from CI: actual backup restore, staging PostgREST, proxy topology and owner acceptance remain gates. No production mutation is authorized.
