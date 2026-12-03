-- Only disposable DB after retirement and half-hour migration.
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE p jsonb; b jsonb; c jsonb; tok text; stale text; n int;
BEGIN
 p:='{"date":"2035-04-01","time":"13:00","stylist":"Bank","gender":"female","name":"Synthetic","service":"ตัดผมหญิง","phone":"","note":"","duration_minutes":60}';
 b:=public.adore_owner_command_v4('booking_create',p);
 IF (b->>'duration_minutes')::int<>120 THEN RAISE EXCEPTION 'female duration incorrect'; END IF;
 BEGIN PERFORM public.adore_owner_command_v4('booking_create',p||'{"time":"14:30","gender":"male","service":"ตัดผมชาย"}'); RAISE EXCEPTION 'overlap accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 c:=public.adore_owner_command_v4('booking_create',p||'{"time":"15:00","gender":"male","service":"ตัดผมชาย"}');
 IF (c->>'duration_minutes')::int<>60 THEN RAISE EXCEPTION 'male duration incorrect'; END IF;
 PERFORM public.adore_owner_command_v4('booking_update',p||jsonb_build_object('id',b->>'id','name','Changed metadata'));
 p:=p||'{"stylist":"Sindy","service":"ทำสี","time":"13:00","duration_minutes":360}';
 b:=public.adore_owner_command_v4('booking_create',p);
 IF (b->>'duration_minutes')::int<>60 THEN RAISE EXCEPTION 'Sindy intake buffer incorrect'; END IF;
 BEGIN PERFORM public.adore_owner_command_v4('booking_create',p||'{"time":"13:30"}'); RAISE EXCEPTION 'unconfirmed overlap accepted' USING ERRCODE='XX000'; EXCEPTION WHEN SQLSTATE 'P0409' THEN GET STACKED DIAGNOSTICS tok=PG_EXCEPTION_DETAIL; END;
 IF tok IS NULL THEN RAISE EXCEPTION 'missing token'; END IF;
 BEGIN PERFORM public.adore_owner_command_v4('booking_create',p||jsonb_build_object('time','13:00','overlap_token',tok)); RAISE EXCEPTION 'duplicate start accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 c:=public.adore_owner_command_v4('booking_create',p||jsonb_build_object('time','13:30','overlap_token',tok));
 IF (c->>'sindy_overlap_confirmed')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'override marker missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM adore_owner_security.booking_audit WHERE booking_id=(c->>'id')::bigint AND changed_fields @> ARRAY['sindy_overlap_confirmed']) THEN RAISE EXCEPTION 'override audit missing'; END IF;
 -- Stale challenge: change the overlapping set before confirming.
 p:=p||'{"time":"14:00"}';
 BEGIN PERFORM public.adore_owner_command_v4('booking_create',p); RAISE EXCEPTION 'unconfirmed overlap accepted' USING ERRCODE='XX000'; EXCEPTION WHEN SQLSTATE 'P0409' THEN GET STACKED DIAGNOSTICS stale=PG_EXCEPTION_DETAIL; END;
 PERFORM public.adore_owner_command_v4('booking_delete',jsonb_build_object('id',c->>'id'));
 PERFORM public.adore_owner_command_v4('booking_create',p||'{"time":"14:30"}');
 BEGIN PERFORM public.adore_owner_command_v4('booking_create',p||jsonb_build_object('overlap_token',stale)); RAISE EXCEPTION 'stale token accepted' USING ERRCODE='XX000'; EXCEPTION WHEN SQLSTATE 'P0409' THEN NULL; END;
 -- Existing short Bank female appointments are protected as 120 minutes without rewriting them.
 PERFORM public.adore_owner_command_v3('booking_create','{"date":"2035-04-03","time":"13:00","stylist":"Bank","gender":"female","name":"Legacy synthetic","service":"ตัดผมหญิง","phone":"","note":"","duration_minutes":60}');
 BEGIN PERFORM public.adore_owner_command_v4('booking_create','{"date":"2035-04-03","time":"14:30","stylist":"Bank","gender":"male","name":"Synthetic","service":"ตัดผมชาย","phone":"","note":"","duration_minutes":60}'); RAISE EXCEPTION 'legacy protection missing' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 -- direct special must obey Bank duration and same-day limit.
 b:=public.adore_owner_command_v4('direct_special_create','{"date":"2035-04-02","time":"09:30","stylist":"Bank","gender":"female","name":"Synthetic","service":"ตัดผมหญิง","phone":"","note":"","duration_minutes":60}');
 IF (b->>'duration_minutes')::int<>120 OR (b->>'is_special')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'special duration'; END IF;
 BEGIN PERFORM public.adore_owner_command_v4('direct_special_create','{"date":"2035-04-02","time":"23:00","stylist":"Bank","gender":"female","name":"Synthetic","service":"ตัดผมหญิง","phone":"","note":"","duration_minutes":60}'); RAISE EXCEPTION 'cross-midnight special accepted' USING ERRCODE='XX000'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Preserve V3 backup format with new nullable field.
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.adore_emergency_snapshot_v3(repeat('a',64),NULL)->'tables'->'bookings') AS elem(value) WHERE elem.value ? 'sindy_overlap_confirmed') THEN RAISE EXCEPTION 'backup missing marker'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.adore_owner_command_v4(text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.adore_owner_command_v4(text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.adore_owner_command_v4(text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'unsafe grants'; END IF;
END $$;
ROLLBACK;
\echo PASS staff policy: Bank duration, Sindy confirmation, stale token, duplicate start, audit, direct special, backup, permissions
