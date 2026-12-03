-- PROPOSAL ONLY. Apply to a disposable database first. Not a deployed migration.
-- No customer table, booking record, backup routine or existing cron is touched.
BEGIN;
CREATE SCHEMA adore_owner_security;
REVOKE ALL ON SCHEMA adore_owner_security FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA adore_owner_security TO service_role;

CREATE TABLE adore_owner_security.pin_failures (
  client_key text NOT NULL CHECK (client_key ~ '^[0-9a-f]{64}$'),
  failed_at timestamptz NOT NULL
);
ALTER TABLE adore_owner_security.pin_failures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON adore_owner_security.pin_failures FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON adore_owner_security.pin_failures TO service_role;
CREATE INDEX pin_failures_time_idx ON adore_owner_security.pin_failures(failed_at);

CREATE FUNCTION public.adore_pin_attempt_v1(p_client text, p_matches boolean)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  t timestamptz;
  n_ip integer;
  n_recent integer;
  n_day integer;
  oldest_ip timestamptz;
  oldest_recent timestamptz;
  oldest_day timestamptz;
  unlock_at timestamptz;
BEGIN
  IF p_client IS NULL OR p_client !~ '^[0-9a-f]{64}$' OR p_matches IS NULL THEN
    RAISE EXCEPTION 'Invalid PIN accounting input' USING ERRCODE='22023';
  END IF;
  -- Separate from the existing booking transaction lock.
  PERFORM pg_advisory_xact_lock(20260912, 2);
  t := clock_timestamp();
  -- Expire only authentication failure counters, never booking data.
  DELETE FROM adore_owner_security.pin_failures
    WHERE failed_at <= t - interval '24 hours';
  SELECT count(*), min(failed_at) INTO n_day, oldest_day
    FROM adore_owner_security.pin_failures;
  SELECT count(*), min(failed_at) INTO n_recent, oldest_recent
    FROM adore_owner_security.pin_failures WHERE failed_at > t - interval '15 minutes';
  SELECT count(*), min(failed_at) INTO n_ip, oldest_ip
    FROM adore_owner_security.pin_failures
    WHERE client_key=p_client AND failed_at > t - interval '15 minutes';
  unlock_at := greatest(
    CASE WHEN n_ip >= 5 THEN oldest_ip + interval '15 minutes' END,
    CASE WHEN n_recent >= 10 THEN oldest_recent + interval '15 minutes' END,
    CASE WHEN n_day >= 20 THEN oldest_day + interval '24 hours' END
  );
  IF unlock_at IS NOT NULL AND unlock_at > t THEN
    RETURN jsonb_build_object('status',429,'retry_after',greatest(1,ceil(extract(epoch FROM unlock_at-t))::integer));
  END IF;
  IF p_matches THEN RETURN jsonb_build_object('status',200); END IF;
  INSERT INTO adore_owner_security.pin_failures(client_key,failed_at) VALUES (p_client,t);
  RETURN jsonb_build_object('status',401);
END;
$$;
REVOKE ALL ON FUNCTION public.adore_pin_attempt_v1(text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adore_pin_attempt_v1(text,boolean) TO service_role;
COMMIT;
