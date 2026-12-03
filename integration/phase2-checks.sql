-- Run only against disposable synthetic DB.
BEGIN;
ALTER TABLE public.online_requests RENAME TO fixture_retired_online_requests;
ALTER TABLE public.booking_legacy RENAME TO fixture_retired_booking_legacy;
ALTER TABLE public.public_closed_days RENAME TO fixture_retired_public_closed_days;
SET LOCAL ROLE service_role;
DO $$
DECLARE p jsonb; b jsonb; snap jsonb; hash text; rule jsonb; response jsonb;
BEGIN
 p:='{"date":"2031-05-10","time":"13:00","stylist":"Bank","name":"Synthetic","phone":"","service":"Fixture","note":"","gender":"male","duration_minutes":60}';
 b:=public.adore_owner_command_v3('booking_create',p);
 IF b->>'id' IS NULL OR b ? 'online_request_id' THEN RAISE EXCEPTION 'v3 create'; END IF;
 IF (public.adore_calendar_counts_v3()->>'2031-05-10')::int<>1 THEN RAISE EXCEPTION 'calendar counts'; END IF;
 BEGIN
   PERFORM public.adore_owner_command_v3('booking_create',p);
   RAISE EXCEPTION 'collision accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 b:=public.adore_owner_command_v3('booking_update',p||jsonb_build_object('id',b->>'id','time','14:00','note','changed'));
 IF b->>'note'<>'changed' THEN RAISE EXCEPTION 'update'; END IF;
 rule:=jsonb_build_object('date','2031-05-10','stylist','Bank','kind','extra','start_min',600,'end_min',720);
 response:=public.adore_owner_command_v3('hours_preview',rule);
 rule:=public.adore_owner_command_v3('hours_add',rule||jsonb_build_object('confirm_token',response->>'confirm_token'));
 response:=public.adore_owner_command_v3('special_booking_create',p||jsonb_build_object('time','10:00'));
 IF response->>'id' IS NULL THEN RAISE EXCEPTION 'special create'; END IF;
 PERFORM public.adore_owner_command_v3('hours_delete',jsonb_build_object('id',rule->>'id'));
 PERFORM public.adore_owner_command_v3('close',jsonb_build_object('date','2031-05-11'));
 IF (public.adore_owner_command_v3('hours_list','{"date":"2031-05-11"}')->>'shop_closed')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'closure'; END IF;
 response:=public.adore_direct_special_v3(p||jsonb_build_object('date','2031-05-11','time','10:00'));
 IF (response->>'status')::int<>403 THEN RAISE EXCEPTION 'closed direct'; END IF;
 PERFORM public.adore_owner_command_v3('open',jsonb_build_object('date','2031-05-11'));
 response:=public.adore_direct_special_v3(p||jsonb_build_object('date','2031-05-11','time','10:00'));
 IF (response->>'status')::int<>201 THEN RAISE EXCEPTION 'direct create'; END IF;
 response:=public.adore_direct_special_v3(p||jsonb_build_object('date','2031-05-11','time','10:30'));
 IF (response->>'status')::int<>409 THEN RAISE EXCEPTION 'direct collision'; END IF;
 snap:=public.adore_emergency_snapshot_v3(repeat('a',64),NULL);
 IF (snap->>'schema_version')::int<>3 OR NOT (snap->'tables' ?& ARRAY['bookings','closed_days','adore_special_hours'])
    OR (SELECT count(*) FROM jsonb_object_keys(snap->'tables'))<>3
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(snap->'tables'->'bookings') x WHERE x ? 'online_request_id') THEN
   RAISE EXCEPTION 'v3 backup contract';
 END IF;
 hash:=snap->>'hash';
 snap:=public.adore_emergency_snapshot_v3(repeat('a',64),hash);
 IF (snap->>'unchanged')::boolean IS NOT TRUE OR snap ? 'tables' THEN RAISE EXCEPTION 'unchanged payload'; END IF;
 BEGIN
   PERFORM public.adore_emergency_snapshot_v3(repeat('b',64),NULL);
   RAISE EXCEPTION 'wrong token accepted' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.adore_owner_command_v3('booking_delete',jsonb_build_object('id',b->>'id'));
 IF (SELECT count(*) FROM adore_owner_security.booking_audit WHERE booking_id=(b->>'id')::bigint)<>3 THEN RAISE EXCEPTION 'audit insert/update/delete'; END IF;
 IF public.adore_emergency_snapshot_v3(repeat('a',64),hash)->>'unchanged'<>'false' THEN RAISE EXCEPTION 'changed hash'; END IF;
END;
$$;
RESET ROLE;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM (VALUES('public.adore_owner_command_v3(text,jsonb)'),('public.adore_direct_special_v3(jsonb)'),('public.adore_calendar_counts_v3()'),('public.adore_emergency_snapshot_v3(text,text)')) f(sig)
  WHERE has_function_privilege('anon',f.sig,'EXECUTE') OR has_function_privilege('authenticated',f.sig,'EXECUTE') OR NOT has_function_privilege('service_role',f.sig,'EXECUTE')) THEN
  RAISE EXCEPTION 'unsafe v3 privileges';
 END IF;
END;
$$;
ROLLBACK;
\echo PASS Phase 2 three-table RPC, calendar, backup authentication, hash, audit and retired-table independence
