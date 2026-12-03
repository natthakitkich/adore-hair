# Database compatibility and backup audit (2026-12-03)

Development branch only; no live SQL changes authorized.

Read-only verification of the existing Supabase project: 340 booking rows, zero pending online requests, zero bookings linked to online requests. These are counts at the time of the audit, not a permanent assumption. Existing backup RPC adore_emergency_snapshot_v2 references bookings, online_requests, closed_days and adore_special_hours; its execute permission is restricted to service_role among the checked API roles. Existing daily cron remains active with a 60-day booking-date retention rule (20:00 GMT / 03:00 ICT).

The website's owner operations delegate to adore_owner_command, which delegates to adore_command, which checks adore_busy. Keep the historical tables and functions and all existing records intact. Retired public and LINE endpoints must remain inaccessible. The read-only /owner/requests API is retained for compatibility, but the owner UI now retrieves date-scoped availability with /owner/availability. Historical pending slots still block bookings, even if new records unexpectedly appear. The API bundles two database reads; it reduces browser requests, not necessarily the database query count. While editing a booking, the background refresh is paused; edit-date changes fetch fresh availability.

Backup restore readiness remains unverified: the RPC exists but that does not prove Google Apps Script snapshots are current or restorable. No actual customer rows or backup credentials were read in this audit. Verify the destination, latest successful snapshot, row counts and restore into an isolated environment before production changes. Do not invoke a full snapshot or export customer records into GitHub, logs, or chat.

A direct special booking still checks conflicts and writes in separate database operations. Do not silently change its time/closure semantics; design an atomic replacement in a staging database and test it before any approved migration.
