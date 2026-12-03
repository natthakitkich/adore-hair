-- Disposable fixture only. Grant update/delete for service role only inside rolled-back test.
BEGIN;
GRANT UPDATE,DELETE ON public.bookings TO service_role;
DO $$
BEGIN
  IF has_function_privilege('anon','public.adore_booking_audit_list_v1(bigint,integer)','EXECUTE') OR
     has_function_privilege('authenticated','public.adore_booking_audit_list_v1(bigint,integer)','EXECUTE') OR
     NOT has_function_privilege('service_role','public.adore_booking_audit_list_v1(bigint,integer)','EXECUTE') OR
     has_table_privilege('service_role','adore_owner_security.booking_audit','DELETE') OR
     has_table_privilege('service_role','adore_owner_security.booking_audit','UPDATE') OR
     has_table_privilege('anon','adore_owner_security.booking_audit','SELECT') OR
     has_table_privilege('authenticated','adore_owner_security.booking_audit','SELECT') OR
     has_function_privilege('service_role','adore_owner_security.prune_booking_audit_v1()','EXECUTE')
  THEN RAISE EXCEPTION 'Audit permission failure'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='adore_owner_security.booking_audit'::regclass)
  THEN RAISE EXCEPTION 'Missing audit RLS'; END IF;
END;
$$;
SET LOCAL ROLE service_role;
DO $$
DECLARE bid bigint; n int; a jsonb; first_page jsonb; next_page jsonb;
BEGIN
  INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service,note)
    VALUES('2030-02-01','10:00','Bank','Fixture private name','Fixture private phone','male','Fixture private service','Fixture private note') RETURNING id INTO bid;
  UPDATE public.bookings SET time='11:00',name='Fixture changed name',note='Fixture changed note' WHERE id=bid;
  UPDATE public.bookings SET name=name WHERE id=bid;
  DELETE FROM public.bookings WHERE id=bid;
  SELECT count(*) INTO n FROM adore_owner_security.booking_audit WHERE booking_id=bid;
  IF n<>3 THEN RAISE EXCEPTION 'Expected exactly three audit records, got %',n; END IF;
  IF NOT EXISTS(SELECT 1 FROM adore_owner_security.booking_audit WHERE booking_id=bid AND action='UPDATE' AND changed_fields @> ARRAY['time','name','note'] AND cardinality(changed_fields)=3) THEN RAISE EXCEPTION 'Changed fields mismatch'; END IF;
  a:=public.adore_booking_audit_list_v1(NULL,50);
  IF a::text LIKE '%Fixture private%' OR a::text LIKE '%Fixture changed%' THEN RAISE EXCEPTION 'Raw private value leaked'; END IF;
  first_page:=public.adore_booking_audit_list_v1(NULL,1);
  next_page:=public.adore_booking_audit_list_v1((first_page->>'next_cursor')::bigint,1);
  IF jsonb_array_length(first_page->'events')<>1 OR jsonb_array_length(next_page->'events')<>1 OR first_page->'events'->0->>'id'=next_page->'events'->0->>'id' THEN RAISE EXCEPTION 'Paging failure'; END IF;
  BEGIN
    INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service) VALUES('2030-02-02','10:00','Bank','Rollback fixture','','male','fixture') RETURNING id INTO bid;
    RAISE EXCEPTION 'Force rollback' USING ERRCODE='P1234';
  EXCEPTION WHEN SQLSTATE 'P1234' THEN NULL;
  END;
  IF EXISTS(SELECT 1 FROM public.bookings WHERE id=bid) OR EXISTS(SELECT 1 FROM adore_owner_security.booking_audit WHERE booking_id=bid) THEN RAISE EXCEPTION 'Audit/booking rollback mismatch'; END IF;
END;
$$;
RESET ROLE;
-- Verify postgres/cron path and retention without actual cron or customer rows.
DO $$
DECLARE bid bigint; cutoff date:=(clock_timestamp() AT TIME ZONE 'Asia/Bangkok')::date-60;
BEGIN
  INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service) VALUES(cutoff-1,'08:00','Bank','Expired fixture','','male','fixture') RETURNING id INTO bid;
  DELETE FROM public.bookings WHERE id=bid;
  IF EXISTS(SELECT 1 FROM adore_owner_security.booking_audit WHERE booking_id=bid) THEN RAISE EXCEPTION 'Expired booking logged'; END IF;
  INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service) VALUES('2030-02-03','08:00','Bank','Definer-style fixture','','male','fixture') RETURNING id INTO bid;
  IF NOT EXISTS(SELECT 1 FROM adore_owner_security.booking_audit WHERE booking_id=bid AND action='INSERT') THEN RAISE EXCEPTION 'Postgres writer not audited'; END IF;
  INSERT INTO adore_owner_security.booking_audit(booking_id,event_at,action,booking_date,booking_time,stylist) VALUES(-1,clock_timestamp()-interval '61 days','DELETE','2030-02-01','10:00','Bank'),(-2,clock_timestamp(),'DELETE',cutoff-1,'10:00','Bank');
  IF public.adore_booking_audit_list_v1(NULL,50)::text LIKE '%"booking_id": "-1"%' OR public.adore_booking_audit_list_v1(NULL,50)::text LIKE '%"booking_id": "-2"%' THEN RAISE EXCEPTION 'Expired audit visible'; END IF;
  PERFORM adore_owner_security.prune_booking_audit_v1();
  IF EXISTS(SELECT 1 FROM adore_owner_security.booking_audit WHERE booking_id IN(-1,-2)) THEN RAISE EXCEPTION 'Audit retention failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid) THEN RAISE EXCEPTION 'Prune modified booking'; END IF;
END;
$$;
-- Simulate the actual SECURITY DEFINER writer shape, without publishing production SQL.
CREATE FUNCTION public.fixture_audit_definer_v1()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE bid bigint;
BEGIN
  INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service) VALUES('2030-02-04','08:00','Bank','Definer fixture','','male','fixture') RETURNING id INTO bid;
  UPDATE public.bookings SET time='09:00' WHERE id=bid;
  DELETE FROM public.bookings WHERE id=bid;
  RETURN bid;
END;
$$;
REVOKE ALL ON FUNCTION public.fixture_audit_definer_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fixture_audit_definer_v1() TO service_role;
SET LOCAL ROLE service_role;
DO $$
DECLARE bid bigint:=public.fixture_audit_definer_v1();
BEGIN
  IF (SELECT count(*) FROM adore_owner_security.booking_audit WHERE booking_id=bid)<>3 THEN RAISE EXCEPTION 'Definer caller audit incomplete'; END IF;
END;
$$;
RESET ROLE;
-- Fail closed: if audit insert permission is lost, the booking must not commit.
REVOKE INSERT ON adore_owner_security.booking_audit FROM service_role;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service) VALUES('2030-02-05','08:00','Bank','Permission failure fixture','','male','fixture');
    RAISE EXCEPTION 'Unaudited insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF EXISTS(SELECT 1 FROM public.bookings WHERE date='2030-02-05') THEN RAISE EXCEPTION 'Booking committed without audit'; END IF;
END;
$$;
RESET ROLE;
ROLLBACK;
