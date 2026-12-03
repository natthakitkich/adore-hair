SET ROLE service_role;
DO $$
DECLARE b jsonb;m jsonb;d jsonb;slip jsonb;tok text:=repeat('a',64);bid text;
BEGIN
 b:=public.adore_owner_command_v7('booking_create','{"date":"2027-01-02","time":"13:00","stylist":"Sindy","name":"Synthetic","gender":"female","service":"ทำสีผม","duration_minutes":60,"deposit":{"status":"paid","amount_satang":50000,"slip_jpeg":"/9j/4P/Z"}}');
 bid:=b->>'id';
 m:=public.adore_deposit_backup_v7(tok,'manifest','{}');d:=m->'deposits'->0;
 IF (d->>'booking_id') IS DISTINCT FROM bid OR d->>'slip_sha256' IS NULL OR d?'jpeg' OR d?'name' THEN RAISE EXCEPTION 'manifest'; END IF;
 slip:=public.adore_deposit_backup_v7(tok,'slip',jsonb_build_object('booking_id',bid,'sha256',d->>'slip_sha256'));
 IF slip->>'jpeg' IS DISTINCT FROM '/9j/4P/Z' THEN RAISE EXCEPTION 'backup evidence mismatch'; END IF;
 IF public.adore_deposit_backup_v7(tok,'slip',jsonb_build_object('booking_id',bid,'sha256',repeat('0',64))) IS NOT NULL THEN RAISE EXCEPTION 'stale evidence'; END IF;
 BEGIN PERFORM public.adore_deposit_backup_v7(repeat('b',64),'manifest','{}'); RAISE EXCEPTION 'invalid token accepted'; EXCEPTION WHEN SQLSTATE '42501' THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN IF has_function_privilege('anon','public.adore_deposit_backup_v7(text,text,jsonb)','EXECUTE') OR has_function_privilege('authenticated','public.adore_deposit_backup_v7(text,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'public backup execute'; END IF; END $$;
SELECT 'V7_BACKUP_SQL_PASS' AS result;
