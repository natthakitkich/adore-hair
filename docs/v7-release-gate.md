# V7 release gate: deposits, evidence and emergency backup

## Existing production baseline
- V6.1, no changes to booking history or Assist.
- The V3 emergency snapshot is intentionally unchanged and exports bookings, closed_days and adore_special_hours only.
- The staged Google Apps Script v3.1 validates those exact table names and the approved nullable Sindy overlap field. Adding fields/tables to the V3 endpoint without a coordinated script upgrade will break validation.
- Production cron job adore-bookings-cleanup-60days was found inactive on 2026-12-03. Do not enable it as part of this release. Audit-retention job is separate.

## Staged separate backup extension (not deployed)
- Preserve current backup endpoints, token, existing script properties, trigger, spreadsheets and archive files.
- Candidate SQL: db/v7-deposit-backup.sql; candidate Edge Function: supabase/functions/adore-deposit-backup-v7/index.ts; candidate companion: backup/Adore_Deposit_Backup_v7.gs. No existing endpoint or Apps Script was changed.
- If slip backup is approved, confirm folder sharing with named users manually (PRIVATE link status alone is not enough). Companion stores content-addressed JPEGs and only commits a manifest after every referenced file is verified. Batches at most 25 new images per run, then resumes; optional separate 15-minute trigger requires successful complete initial backup. No archive deletion or public links. Existing booking trigger untouched.
- Test verifyDepositBackupV7() read-only first; then backupDepositsV7() with synthetic test evidence before installing a trigger. Verify access, privacy, completeness and sample restore. The current code does not restore records automatically.
- Never imply an image proves a successful bank transfer. Owner confirmation remains manual.
- A deposit is linked to its booking. Current draft cascades deletion of deposit and image when the booking is deleted. The UI explicitly warns; retention after cancellation/deletion and whether to archive financial evidence must be agreed before enabling real deposits.
- V7 flag remains off until migration, backup/privacy retention decision and controlled release approval.
- Rollback: disable SINDY_DEPOSITS and redeploy prior V6.1 application; retain new table and recorded data; no destructive down migration.
