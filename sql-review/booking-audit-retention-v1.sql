-- Separate proposed installation, only after review of existing pg_cron configuration.
-- Execute as postgres (same owner as existing retention job), after booking-audit-v1.sql.
-- This job touches ONLY the audit table. Existing job 1 is not modified.
BEGIN;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='adore-booking-audit-retention-v1') THEN
    RAISE EXCEPTION 'Audit retention job already exists; inspect before proceeding';
  END IF;
  PERFORM cron.schedule('adore-booking-audit-retention-v1','10 20 * * *','SELECT adore_owner_security.prune_booking_audit_v1()');
END;
$$;
COMMIT;
