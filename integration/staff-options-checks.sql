BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE p jsonb; b jsonb; a jsonb; marker jsonb;
BEGIN
 IF (public.adore_owner_command_v5('staff_settings_get','{}')->>'assist_active')::boolean THEN RAISE EXCEPTION 'Assist default must be off'; END IF;
 p:='{"date":"2036-01-01","time":"13:00","stylist":"Bank","gender":"female","name":"Synthetic","service":"wrong label","phone":"","note":"","duration_minutes":60}';
 b:=public.adore_owner_command_v5('booking_create',p);
 IF b->>'service'<>'ตัดผมหญิง' OR (b->>'duration_minutes')::int<>120 THEN RAISE EXCEPTION 'Bank rules incorrect'; END IF;
 b:=public.adore_owner_command_v5('booking_update',p||jsonb_build_object('id',b->>'id','gender','male'));
 IF b->>'service'<>'ตัดผมชาย' OR (b->>'duration_minutes')::int<>60 THEN RAISE EXCEPTION 'Bank gender edit incorrect'; END IF;
 a:=public.adore_owner_command_v4('booking_create',p||'{"date":"2036-01-02","service":"Historical custom"}');
 b:=public.adore_owner_command_v5('booking_update',p||jsonb_build_object('date','2036-01-02','id',a->>'id','service','modified'));
 IF b->>'service'<>'Historical custom' THEN RAISE EXCEPTION 'historical label lost'; END IF;
 p:=p||'{"stylist":"Assist","service":"Fixture","time":"14:00"}';
 BEGIN PERFORM public.adore_owner_command_v5('booking_create',p);RAISE EXCEPTION 'inactive Assist booked' USING ERRCODE='XX000';EXCEPTION WHEN raise_exception THEN NULL;END;
 BEGIN PERFORM public.adore_owner_command_v5('direct_special_create',p);RAISE EXCEPTION 'inactive special booked' USING ERRCODE='XX000';EXCEPTION WHEN raise_exception THEN NULL;END;
 PERFORM public.adore_owner_command_v5('staff_settings_set','{"assist_active":true}');
 b:=public.adore_owner_command_v5('booking_create',p);
 PERFORM public.adore_owner_command_v5('staff_settings_set','{"assist_active":false}');
 a:=public.adore_owner_command_v5('booking_update',p||jsonb_build_object('id',b->>'id','name','Edit historical'));
 IF a->>'name'<>'Edit historical' THEN RAISE EXCEPTION 'historical Assist edit failed';END IF;
 BEGIN PERFORM public.adore_owner_command_v5('booking_update',p||jsonb_build_object('id',b->>'id','time','16:00'));RAISE EXCEPTION 'inactive Assist moved' USING ERRCODE='XX000';EXCEPTION WHEN raise_exception THEN NULL;END;
 marker:=public.adore_emergency_snapshot_v3(repeat('a',64),NULL);
 IF (SELECT count(*) FROM jsonb_object_keys(marker->'tables'))<>3 THEN RAISE EXCEPTION 'backup contract changed';END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.adore_owner_command_v5(text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.adore_owner_command_v5(text,jsonb)','EXECUTE') OR NOT has_function_privilege('service_role','public.adore_owner_command_v5(text,jsonb)','EXECUTE') OR has_table_privilege('anon','adore_owner_security.staff_settings','SELECT') OR has_table_privilege('authenticated','adore_owner_security.staff_settings','SELECT') THEN RAISE EXCEPTION 'unsafe grants';END IF;
END $$;
ROLLBACK;
\echo PASS staff options Bank canonicalization, legacy label, inactive Assist all paths, settings, unchanged backup, grants
