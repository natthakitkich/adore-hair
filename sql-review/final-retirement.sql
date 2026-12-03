-- FINAL RETIREMENT PROPOSAL. Destructive. Explicit separate operator approval required.
-- Do not run on a database without verified V3 backup and active V3 app.
BEGIN;
SET LOCAL lock_timeout='5s';
SELECT pg_advisory_xact_lock(20260912,1);
LOCK TABLE public.bookings, public.booking_legacy, public.public_closed_days, public.online_requests IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.bookings WHERE online_request_id IS NOT NULL)
 OR EXISTS(SELECT 1 FROM public.online_requests WHERE status NOT IN ('cancelled','rejected'))
 OR (SELECT count(*) FROM public.online_requests)<>5
 OR (SELECT count(*) FROM public.public_closed_days)<>1
 OR EXISTS(SELECT 1 FROM public.booking_legacy)
 THEN RAISE EXCEPTION 'Legacy retirement preflight mismatch; stop and review'; END IF;
END $$;
-- Preserve existing audit entries and their historical changed_fields labels.
CREATE OR REPLACE FUNCTION adore_owner_security.capture_booking_audit_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE r public.bookings%ROWTYPE; fields text[]:='{}'; cutoff date;
BEGIN
  cutoff:=(clock_timestamp() AT TIME ZONE 'Asia/Bangkok')::date-60;
  IF TG_OP='DELETE' THEN r:=OLD; ELSE r:=NEW; END IF;
  -- No logs for bookings already outside retention; includes daily cron expiry.
  IF r.date<cutoff THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' THEN
    fields:=array_remove(ARRAY[
      CASE WHEN OLD.date IS DISTINCT FROM NEW.date THEN 'date' END,
      CASE WHEN OLD.time IS DISTINCT FROM NEW.time THEN 'time' END,
      CASE WHEN OLD.stylist IS DISTINCT FROM NEW.stylist THEN 'stylist' END,
      CASE WHEN OLD.duration_minutes IS DISTINCT FROM NEW.duration_minutes THEN 'duration_minutes' END,
      CASE WHEN OLD.name IS DISTINCT FROM NEW.name THEN 'name' END,
      CASE WHEN OLD.phone IS DISTINCT FROM NEW.phone THEN 'phone' END,
      CASE WHEN OLD.service IS DISTINCT FROM NEW.service THEN 'service' END,
      CASE WHEN OLD.note IS DISTINCT FROM NEW.note THEN 'note' END,
      CASE WHEN OLD.gender IS DISTINCT FROM NEW.gender THEN 'gender' END,
      CASE WHEN OLD.is_special IS DISTINCT FROM NEW.is_special THEN 'is_special' END
    ]::text[],NULL);
    IF cardinality(fields)=0 THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO adore_owner_security.booking_audit(booking_id,action,booking_date,booking_time,stylist,changed_fields)
  VALUES(r.id,TG_OP,r.date,r.time,r.stylist,fields);
  RETURN NULL; -- AFTER trigger; same transaction, audit write failure rolls back booking.
END;
$$;
-- Remove retired functions only; V3 RPCs remain callable with identical signatures.
DROP FUNCTION public.adore_owner_command(text,jsonb) RESTRICT;
DROP FUNCTION public.adore_direct_special_v1(jsonb) RESTRICT;
DROP FUNCTION public.adore_command(text,jsonb) RESTRICT;
DROP FUNCTION public.adore_busy(date,time,integer,text,text,uuid) RESTRICT;
DROP FUNCTION public.adore_emergency_snapshot_v2(text,text) RESTRICT;
-- The partial unique index on the retired column is removed by the column drop.
ALTER TABLE public.bookings DROP COLUMN online_request_id RESTRICT;
DROP TABLE public.online_requests RESTRICT;
DROP TABLE public.public_closed_days RESTRICT;
DROP TABLE public.booking_legacy RESTRICT;
COMMIT;
