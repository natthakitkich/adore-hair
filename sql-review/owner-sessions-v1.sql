-- Additive proposal only. No customer table, existing RPC, backup or cron changes.
BEGIN;
CREATE TABLE adore_owner_security.owner_sessions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  session_key text NOT NULL UNIQUE CHECK (session_key ~ '^[0-9a-f]{64}$'),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL
);
ALTER TABLE adore_owner_security.owner_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON adore_owner_security.owner_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,DELETE ON adore_owner_security.owner_sessions TO service_role;
CREATE INDEX owner_sessions_expiry_idx ON adore_owner_security.owner_sessions(expires_at);

CREATE FUNCTION public.adore_owner_session_v1(p_action text,p_key text,p_id uuid DEFAULT NULL,p_label text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE t timestamptz; devices jsonb;
BEGIN
  IF p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$' OR p_action IS NULL OR p_action NOT IN ('create','check','list','logout','revoke','revoke_all') THEN
    RAISE EXCEPTION 'Invalid session input' USING ERRCODE='22023';
  END IF;
  IF p_action <> 'check' THEN PERFORM pg_advisory_xact_lock(20260912,3); END IF;
  t:=clock_timestamp();
  IF p_action='create' THEN
    IF p_label IS NULL OR length(p_label) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Invalid device label' USING ERRCODE='22023'; END IF;
    DELETE FROM adore_owner_security.owner_sessions WHERE expires_at<=t;
    -- Cap storage at 50 sessions; evict oldest sessions only after successful credential validation by server.
    DELETE FROM adore_owner_security.owner_sessions WHERE id IN (
      SELECT id FROM adore_owner_security.owner_sessions ORDER BY issued_at DESC,id DESC OFFSET 49
    );
    INSERT INTO adore_owner_security.owner_sessions(session_key,label,expires_at) VALUES(p_key,p_label,t+interval '30 days');
    RETURN jsonb_build_object('status',200);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM adore_owner_security.owner_sessions WHERE session_key=p_key AND expires_at>t) THEN
    RETURN jsonb_build_object('status',401);
  END IF;
  IF p_action='check' THEN RETURN jsonb_build_object('status',200); END IF;
  IF p_action='list' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'issued_at',s.issued_at,'expires_at',s.expires_at,'current',s.session_key=p_key) ORDER BY s.issued_at DESC),'[]'::jsonb)
    INTO devices FROM adore_owner_security.owner_sessions s WHERE s.expires_at>t;
    RETURN jsonb_build_object('status',200,'devices',devices);
  END IF;
  IF p_action='logout' THEN DELETE FROM adore_owner_security.owner_sessions WHERE session_key=p_key;
  ELSIF p_action='revoke' THEN
    IF p_id IS NULL THEN RAISE EXCEPTION 'Missing device ID' USING ERRCODE='22023'; END IF;
    DELETE FROM adore_owner_security.owner_sessions WHERE id=p_id;
  ELSIF p_action='revoke_all' THEN DELETE FROM adore_owner_security.owner_sessions;
  END IF;
  RETURN jsonb_build_object('status',200);
END;
$$;
REVOKE ALL ON FUNCTION public.adore_owner_session_v1(text,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_owner_session_v1(text,text,uuid,text) TO service_role;
COMMIT;
