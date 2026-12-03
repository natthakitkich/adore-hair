DO $$
BEGIN
 IF (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE')<>3
 OR EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bookings' AND column_name='online_request_id')
 OR to_regclass('public.bookings_online_request_unique') IS NOT NULL
 OR to_regprocedure('public.adore_owner_command(text,jsonb)') IS NOT NULL
 OR to_regprocedure('public.adore_direct_special_v1(jsonb)') IS NOT NULL
 OR to_regprocedure('public.adore_emergency_snapshot_v2(text,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Retired dependencies remain'; END IF;
 IF (SELECT hash FROM cleanup_before) IS DISTINCT FROM public.adore_emergency_snapshot_v3(repeat('a',64),NULL)->>'hash'
 OR (SELECT audit_count FROM cleanup_before) IS DISTINCT FROM (SELECT count(*) FROM adore_owner_security.booking_audit)
 THEN RAISE EXCEPTION 'Retained snapshot or audit changed'; END IF;
END $$;
\echo PASS exact operational snapshot hash and audit count unchanged after physical DROP
