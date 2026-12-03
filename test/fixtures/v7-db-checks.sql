SET ROLE service_role;
DO $$
DECLARE p jsonb:='{"date":"2027-01-01","time":"13:00","stylist":"Sindy","name":"Synthetic","gender":"female","service":"ทำสีผม","duration_minutes":60}'::jsonb; b jsonb; bid bigint; bank jsonb; n int;
BEGIN
 b:=public.adore_owner_command_v7('booking_create',p||'{"deposit":{"status":"paid","amount_satang":50025,"slip_jpeg":"/9j/4P/Z"}}');
 bid:=(b->>'id')::bigint;
 IF b#>>'{deposit,status}' IS DISTINCT FROM 'paid' OR (b#>>'{deposit,amount_satang}')::bigint IS DISTINCT FROM 50025 THEN RAISE EXCEPTION 'deposit create'; END IF;
 IF public.adore_owner_command_v7('deposit_slip',jsonb_build_object('id',bid))->>'jpeg' IS DISTINCT FROM '/9j/4P/Z' THEN RAISE EXCEPTION 'slip roundtrip'; END IF;
 IF jsonb_array_length(public.adore_owner_command_v7('deposit_list','{"date":"2027-01-01"}'))<>1 THEN RAISE EXCEPTION 'metadata list'; END IF;
 BEGIN
  PERFORM public.adore_owner_command_v7('booking_create',p||'{"time":"13:30","deposit":{"status":"pending","amount_satang":50000}}');
  RAISE EXCEPTION 'overlap unexpectedly accepted';
 EXCEPTION WHEN SQLSTATE 'P0409' THEN NULL; END;
 BEGIN
  PERFORM public.adore_owner_command_v7('booking_create',p||'{"stylist":"Bank","deposit":{"status":"paid","amount_satang":50000}}');
  RAISE EXCEPTION 'Bank deposit unexpectedly accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
 SELECT count(*) INTO n FROM public.bookings; IF n<>1 THEN RAISE EXCEPTION 'atomic rollback failed'; END IF;
 bank:=public.adore_owner_command_v7('booking_create',p||'{"stylist":"Bank"}');
 IF bank->>'service' IS DISTINCT FROM 'ตัดผมหญิง' OR (bank->>'duration_minutes')::int IS DISTINCT FROM 120 THEN RAISE EXCEPTION 'Bank regression'; END IF;
 BEGIN
  PERFORM public.adore_owner_command_v7('booking_update',p||jsonb_build_object('id',bid,'deposit','{"status":"pending","amount_satang":50025}'::jsonb));
  RAISE EXCEPTION 'slip loss unexpectedly accepted';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
 IF public.adore_owner_command_v7('deposit_slip',jsonb_build_object('id',bid))->>'jpeg' IS DISTINCT FROM '/9j/4P/Z' THEN RAISE EXCEPTION 'original slip lost'; END IF;
 PERFORM public.adore_owner_command_v7('booking_update',p||jsonb_build_object('id',bid,'deposit','{"status":"pending","amount_satang":50025,"remove_slip":true}'::jsonb));
 IF public.adore_owner_command_v7('deposit_slip',jsonb_build_object('id',bid)) IS NOT NULL THEN RAISE EXCEPTION 'explicit removal failed'; END IF;
 PERFORM public.adore_owner_command_v7('booking_delete',jsonb_build_object('id',bid));
 IF jsonb_array_length(public.adore_owner_command_v7('deposit_list','{"date":"2027-01-01"}'))<>0 THEN RAISE EXCEPTION 'cascade failed'; END IF;
 IF (public.adore_owner_command_v7('staff_settings_get','{}')->>'assist_active')::boolean THEN RAISE EXCEPTION 'Assist active'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN IF has_function_privilege('anon','public.adore_owner_command_v7(text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.adore_owner_command_v7(text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'public execute grant'; END IF; END $$;
SELECT 'V7_SQL_PASS' AS result;
