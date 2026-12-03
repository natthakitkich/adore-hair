-- Additive v3 snapshot; private token and unchanged hash contract preserved.
BEGIN;
CREATE FUNCTION public.adore_emergency_snapshot_v3(backup_token text,known_hash text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE snapshot jsonb; fingerprint text;
BEGIN
 IF backup_token IS NULL OR backup_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS(
   SELECT 1 FROM adore_backup_private.credential c WHERE c.token_hash=extensions.digest(backup_token,'sha256')
 ) THEN RAISE EXCEPTION 'Backup access denied' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
   'bookings',(SELECT coalesce(jsonb_agg(to_jsonb(b)-'online_request_id' ORDER BY b.id),'[]'::jsonb) FROM public.bookings b),
   'closed_days',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.id),'[]'::jsonb) FROM public.closed_days c),
   'adore_special_hours',(SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.id),'[]'::jsonb) FROM public.adore_special_hours h)
 ) INTO snapshot;
 fingerprint:=md5(snapshot::text);
 RETURN jsonb_build_object('schema_version',3,'hash',fingerprint,'unchanged',coalesce(known_hash=fingerprint,false),
   'count',jsonb_array_length(snapshot->'bookings'),'generated_at',now())
   || CASE WHEN known_hash=fingerprint THEN '{}'::jsonb ELSE jsonb_build_object('tables',snapshot) END;
END;
$$;
REVOKE ALL ON FUNCTION public.adore_emergency_snapshot_v3(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_emergency_snapshot_v3(text,text) TO service_role;
COMMIT;
