-- Additive proposal; test in disposable PostgreSQL first. Existing booking/RPC/cron definitions unchanged.
BEGIN;
CREATE TABLE adore_owner_security.booking_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id bigint NOT NULL,
  event_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  action text NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  booking_date date NOT NULL,
  booking_time time NOT NULL,
  stylist text NOT NULL CHECK (stylist IN ('Bank','Sindy','Assist')),
  changed_fields text[] NOT NULL DEFAULT '{}'::text[]
    CHECK (changed_fields <@ ARRAY['date','time','stylist','duration_minutes','name','phone','service','note','gender','is_special','online_request_id']::text[])
);
ALTER TABLE adore_owner_security.booking_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON adore_owner_security.booking_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON adore_owner_security.booking_audit TO service_role;
REVOKE ALL ON SEQUENCE adore_owner_security.booking_audit_id_seq FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SEQUENCE adore_owner_security.booking_audit_id_seq TO service_role;
CREATE INDEX booking_audit_event_at_idx ON adore_owner_security.booking_audit(event_at);
CREATE INDEX booking_audit_date_idx ON adore_owner_security.booking_audit(booking_date);

CREATE FUNCTION adore_owner_security.capture_booking_audit_v1()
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
      CASE WHEN OLD.is_special IS DISTINCT FROM NEW.is_special THEN 'is_special' END,
      CASE WHEN OLD.online_request_id IS DISTINCT FROM NEW.online_request_id THEN 'online_request_id' END
    ]::text[],NULL);
    IF cardinality(fields)=0 THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO adore_owner_security.booking_audit(booking_id,action,booking_date,booking_time,stylist,changed_fields)
  VALUES(r.id,TG_OP,r.date,r.time,r.stylist,fields);
  RETURN NULL; -- AFTER trigger; same transaction, audit write failure rolls back booking.
END;
$$;
REVOKE ALL ON FUNCTION adore_owner_security.capture_booking_audit_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION adore_owner_security.capture_booking_audit_v1() TO service_role;
CREATE TRIGGER adore_booking_audit_v1 AFTER INSERT OR UPDATE OR DELETE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION adore_owner_security.capture_booking_audit_v1();

CREATE FUNCTION public.adore_booking_audit_list_v1(p_before_id bigint DEFAULT NULL,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE result jsonb; n integer; oldest bigint;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR (p_before_id IS NOT NULL AND p_before_id<=0) THEN
    RAISE EXCEPTION 'Invalid audit cursor/limit' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id::text,'booking_id',a.booking_id::text,'event_at',a.event_at,'action',a.action,'booking_date',a.booking_date,'booking_time',a.booking_time,'stylist',a.stylist,'changed_fields',a.changed_fields) ORDER BY a.id DESC),'[]'::jsonb),
    count(*)::integer,min(a.id) INTO result,n,oldest
  FROM (SELECT * FROM adore_owner_security.booking_audit
    WHERE (p_before_id IS NULL OR id<p_before_id)
      AND event_at>=statement_timestamp()-interval '1440 hours'
      AND booking_date>=(statement_timestamp() AT TIME ZONE 'Asia/Bangkok')::date-60
    ORDER BY id DESC LIMIT p_limit) a;
  RETURN jsonb_build_object('events',result,'next_cursor',CASE WHEN n=p_limit THEN oldest::text ELSE NULL END);
END;
$$;
REVOKE ALL ON FUNCTION public.adore_booking_audit_list_v1(bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_booking_audit_list_v1(bigint,integer) TO service_role;

CREATE FUNCTION adore_owner_security.prune_booking_audit_v1()
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE n bigint;
BEGIN
  DELETE FROM adore_owner_security.booking_audit
    WHERE event_at<statement_timestamp()-interval '1440 hours'
       OR booking_date<(statement_timestamp() AT TIME ZONE 'Asia/Bangkok')::date-60;
  GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION adore_owner_security.prune_booking_audit_v1() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
