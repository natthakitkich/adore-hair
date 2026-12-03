-- CI only: synthesize expected retired row counts and missing legacy RPC shapes.
DELETE FROM public.booking_legacy;
DELETE FROM public.online_requests;
INSERT INTO public.online_requests(id,booking_code,customer_name,phone,gender,date,time,stylist,duration_minutes,status)
SELECT gen_random_uuid(),'retired-fixture-'||n,'Synthetic','','male','2030-01-01','17:00','Bank',60,CASE WHEN n<=3 THEN 'cancelled' ELSE 'rejected' END FROM generate_series(1,5) n;
-- The actual legacy function bodies are private. Stub only names/signatures to exercise RESTRICT.
CREATE FUNCTION public.adore_busy(date,time,integer,text,text,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM public.online_requests) $$;
CREATE FUNCTION public.adore_command(text,jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
CREATE FUNCTION public.adore_owner_command(text,jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.adore_command($1,$2) $$;
CREATE FUNCTION public.adore_emergency_snapshot_v2(text,text) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('count',(SELECT count(*) FROM public.booking_legacy)) $$;
-- Record the exact snapshot hash and retained audit state before schema removal.
CREATE TEMP TABLE cleanup_before AS SELECT public.adore_emergency_snapshot_v3(repeat('a',64),NULL)->>'hash' AS hash, (SELECT count(*) FROM adore_owner_security.booking_audit) AS audit_count;
