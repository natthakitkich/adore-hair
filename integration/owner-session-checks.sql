-- Run only against disposable fixture after owner-sessions-v1.sql.
BEGIN;
DO $$
BEGIN
  IF has_function_privilege('anon','public.adore_owner_session_v1(text,text,uuid,text)','EXECUTE') OR
     has_function_privilege('authenticated','public.adore_owner_session_v1(text,text,uuid,text)','EXECUTE') OR
     NOT has_function_privilege('service_role','public.adore_owner_session_v1(text,text,uuid,text)','EXECUTE')
  THEN RAISE EXCEPTION 'Unsafe session RPC permissions'; END IF;
  IF has_table_privilege('anon','adore_owner_security.owner_sessions','SELECT') OR
     has_table_privilege('authenticated','adore_owner_security.owner_sessions','SELECT')
  THEN RAISE EXCEPTION 'Unsafe session table permissions'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='adore_owner_security.owner_sessions'::regclass)
  THEN RAISE EXCEPTION 'RLS missing'; END IF;
END;
$$;
SET LOCAL ROLE service_role;
DO $$
DECLARE a text:=repeat('a',64); b text:=repeat('b',64); c text:=repeat('c',64); d uuid; r jsonb;
BEGIN
  IF (public.adore_owner_session_v1('check',a)->>'status')::int<>401 THEN RAISE EXCEPTION 'Unregistered session accepted'; END IF;
  IF (public.adore_owner_session_v1('create',a,NULL,'Fixture A')->>'status')::int<>200 OR
     (public.adore_owner_session_v1('create',b,NULL,'Fixture B')->>'status')::int<>200 THEN RAISE EXCEPTION 'Session create failed'; END IF;
  r:=public.adore_owner_session_v1('list',a);
  IF jsonb_array_length(r->'devices')<>2 OR r::text LIKE '%session_key%' OR r::text LIKE '%'||a||'%' THEN RAISE EXCEPTION 'Session list unsafe'; END IF;
  SELECT (v->>'id')::uuid INTO d FROM jsonb_array_elements(r->'devices') v WHERE NOT (v->>'current')::boolean;
  IF (public.adore_owner_session_v1('revoke',c,d)->>'status')::int<>401 THEN RAISE EXCEPTION 'Unauthenticated revoke allowed'; END IF;
  IF (public.adore_owner_session_v1('revoke',a,d)->>'status')::int<>200 OR
     (public.adore_owner_session_v1('check',b)->>'status')::int<>401 THEN RAISE EXCEPTION 'Revocation failed'; END IF;
  IF (public.adore_owner_session_v1('logout',a)->>'status')::int<>200 OR
     (public.adore_owner_session_v1('check',a)->>'status')::int<>401 THEN RAISE EXCEPTION 'Logout failed'; END IF;
  PERFORM public.adore_owner_session_v1('create',a,NULL,'Fixture A');
  PERFORM public.adore_owner_session_v1('create',b,NULL,'Fixture B');
  IF (public.adore_owner_session_v1('revoke_all',a)->>'status')::int<>200 OR
     (public.adore_owner_session_v1('check',b)->>'status')::int<>401 THEN RAISE EXCEPTION 'Global revoke failed'; END IF;
END;
$$;
RESET ROLE;
INSERT INTO adore_owner_security.owner_sessions(session_key,label,expires_at) VALUES(repeat('d',64),'Expired fixture',clock_timestamp()-interval '1 second');
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF (public.adore_owner_session_v1('check',repeat('d',64))->>'status')::int<>401 THEN RAISE EXCEPTION 'Expired session accepted'; END IF;
  PERFORM public.adore_owner_session_v1('create',repeat('e',64),NULL,'Fixture new');
  IF EXISTS(SELECT 1 FROM adore_owner_security.owner_sessions WHERE session_key=repeat('d',64)) THEN RAISE EXCEPTION 'Expired session not pruned'; END IF;
END;
$$;
ROLLBACK;
