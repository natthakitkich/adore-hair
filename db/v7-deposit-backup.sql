-- Candidate only. Requires v7-sindy-deposits.sql and separate approval for backup access.
-- Existing backup endpoint and existing credential remain unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION public.adore_deposit_backup_v7(backup_token text,p_action text,p jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog','pg_temp' AS $$
DECLARE rows jsonb; row_data record; slip_hash text;
BEGIN
 IF backup_token IS NULL OR backup_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS (
   SELECT 1 FROM adore_backup_private.credential c WHERE c.token_hash=extensions.digest(backup_token,'sha256')
 ) THEN RAISE EXCEPTION 'Backup access denied' USING ERRCODE='42501'; END IF;
 IF p_action='manifest' THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object(
     'booking_id',d.booking_id::text,'date',b.date,'status',d.status,
     'amount_satang',d.amount_satang,'updated_at',d.updated_at,
     'slip_sha256',CASE WHEN d.slip_jpeg IS NULL THEN NULL ELSE encode(extensions.digest(d.slip_jpeg,'sha256'),'hex') END
   ) ORDER BY d.booking_id),'[]'::jsonb) INTO rows
   FROM adore_owner_security.sindy_deposits d JOIN public.bookings b ON b.id=d.booking_id WHERE b.stylist='Sindy';
   RETURN jsonb_build_object('schema_version',7,'hash',encode(extensions.digest(rows::text,'sha256'),'hex'),'deposits',rows);
 ELSIF p_action='slip' THEN
   IF coalesce(p->>'booking_id','') !~ '^[1-9][0-9]{0,18}$' OR coalesce(p->>'sha256','') !~ '^[a-f0-9]{64}$' THEN
     RAISE EXCEPTION 'Invalid slip request' USING ERRCODE='22023';
   END IF;
   SELECT d.slip_jpeg INTO row_data FROM adore_owner_security.sindy_deposits d JOIN public.bookings b ON b.id=d.booking_id
     WHERE b.stylist='Sindy' AND d.booking_id::text=p->>'booking_id' AND d.slip_jpeg IS NOT NULL;
   IF NOT FOUND THEN RETURN NULL; END IF;
   slip_hash:=encode(extensions.digest(row_data.slip_jpeg,'sha256'),'hex');
   IF slip_hash IS DISTINCT FROM p->>'sha256' THEN RETURN NULL; END IF;
   RETURN jsonb_build_object('booking_id',p->>'booking_id','sha256',slip_hash,'jpeg',replace(encode(row_data.slip_jpeg,'base64'),chr(10),''));
 END IF;
 RAISE EXCEPTION 'Invalid backup action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.adore_deposit_backup_v7(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_deposit_backup_v7(text,text,jsonb) TO service_role;
COMMIT;
