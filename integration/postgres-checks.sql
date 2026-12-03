DO $$
BEGIN
  IF has_function_privilege('anon','public.adore_pin_attempt_v1(text,boolean)','EXECUTE')
    OR has_function_privilege('authenticated','public.adore_pin_attempt_v1(text,boolean)','EXECUTE')
    OR has_schema_privilege('anon','adore_owner_security','USAGE')
    OR has_function_privilege('anon','public.adore_direct_special_v1(jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.adore_direct_special_v1(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Public role unexpectedly permitted';
  END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE a text:=repeat('a',64); b text:=repeat('b',64); r jsonb; i int;
BEGIN
  FOR i IN 1..5 LOOP
    r:=public.adore_pin_attempt_v1(a,false);
    IF (r->>'status')::int<>401 THEN RAISE EXCEPTION 'PIN rejection failed'; END IF;
  END LOOP;
  r:=public.adore_pin_attempt_v1(a,true);
  IF (r->>'status')::int<>429 THEN RAISE EXCEPTION 'IP limit failed'; END IF;
  FOR i IN 1..5 LOOP PERFORM public.adore_pin_attempt_v1(b,false); END LOOP;
  r:=public.adore_pin_attempt_v1(repeat('c',64),true);
  IF (r->>'status')::int<>429 THEN RAISE EXCEPTION 'Global limit failed'; END IF;
END $$;
RESET ROLE;
UPDATE adore_owner_security.pin_failures SET failed_at=failed_at-interval '16 minutes';
SET ROLE service_role;
DO $$
DECLARE r jsonb; i int; p jsonb:='{"date":"2030-01-01","time":"17:30:00","stylist":"Bank","name":"Fixture","gender":"male","service":"","duration_minutes":60}';
BEGIN
  FOR i IN 1..10 LOOP PERFORM public.adore_pin_attempt_v1(lpad(i::text,64,'0'),false); END LOOP;
  r:=public.adore_pin_attempt_v1(repeat('d',64),true);
  IF (r->>'status')::int<>429 THEN RAISE EXCEPTION '24h cap failed'; END IF;
  r:=public.adore_direct_special_v1(p);
  IF (r->>'code') IS DISTINCT FROM 'BOOKING_CONFLICT' THEN RAISE EXCEPTION 'Pending slot not protected'; END IF;
  r:=public.adore_direct_special_v1(jsonb_set(p,'{time}','"10:00:00"'));
  IF (r->>'status')::int<>201 THEN RAISE EXCEPTION 'Direct special failed'; END IF;
  r:=public.adore_direct_special_v1(jsonb_set(p,'{time}','"10:30:00"'));
  IF (r->>'code') IS DISTINCT FROM 'BOOKING_CONFLICT' THEN RAISE EXCEPTION 'Overlap not rejected'; END IF;
END $$;
RESET ROLE;
UPDATE adore_owner_security.pin_failures SET failed_at=failed_at-interval '25 hours';
SET ROLE service_role;
DO $$ BEGIN
  IF (public.adore_pin_attempt_v1(repeat('a',64),true)->>'status')::int<>200 THEN RAISE EXCEPTION 'Expiry failed'; END IF;
END $$;
RESET ROLE;


-- Verify closed days, partial closure and midnight boundaries against schema fixture.
SET ROLE service_role;
DO $$
DECLARE p jsonb:='{"date":"2030-01-03","time":"10:00:00","stylist":"Bank","name":"Fixture","gender":"male","duration_minutes":60}'; r jsonb;
BEGIN
  r:=public.adore_direct_special_v1(p);
  IF (r->>'status')::int IS DISTINCT FROM 403 THEN RAISE EXCEPTION 'Closed day not protected'; END IF;
  r:=public.adore_direct_special_v1(jsonb_set(p,'{date}','"2030-01-04"'));
  IF (r->>'code') IS DISTINCT FROM 'STYLIST_BLOCKED' THEN RAISE EXCEPTION 'Stylist closure not protected'; END IF;
  r:=public.adore_direct_special_v1(jsonb_set(jsonb_set(p,'{date}','"2030-01-05"'),'{time}','"23:30:00"'));
  IF (r->>'status')::int IS DISTINCT FROM 400 THEN RAISE EXCEPTION 'Midnight overflow not protected'; END IF;
END $$;
RESET ROLE;
