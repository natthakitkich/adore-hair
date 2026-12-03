# V7 release gate: deposits, evidence and emergency backup

## Existing production baseline
- V6.1, no changes to booking history or Assist.
- The V3 emergency snapshot is intentionally unchanged and exports bookings, closed_days and adore_special_hours only.
- The staged Google Apps Script v3.1 validates those exact table names and the approved nullable Sindy overlap field. Adding fields/tables to the V3 endpoint without a coordinated script upgrade will break validation.
- Production cron job adore-bookings-cleanup-60days was found inactive on 2026-12-03. Do not enable it as part of this release. Audit-retention job is separate.

## Proposed separate backup extension (not deployed)
- Preserve current backup endpoints, token, existing script properties, trigger, spreadsheets and archive files.
- Use a versioned, private backup path for deposit metadata; avoid putting base64 image data into Sheets cells.
- If slip backup is approved, store each JPEG in a restricted Drive location and record booking ID, evidence hash and file reference in a manifest. Avoid public links, customer names in filenames, and logs of image contents.
- Verify access to the existing private folder, backup completeness, restore of metadata and sample JPEG, and rollback before activation.
- Never imply an image proves a successful bank transfer. Owner confirmation remains manual.
- A deposit is linked to its booking. Current draft cascades deletion of deposit and image when the booking is deleted. The UI explicitly warns; retention after cancellation/deletion and whether to archive financial evidence must be agreed before enabling real deposits.
- V7 flag remains off until migration, backup/privacy retention decision and controlled release approval.
- Rollback: disable SINDY_DEPOSITS and redeploy prior V6.1 application; retain new table and recorded data; no destructive down migration.
