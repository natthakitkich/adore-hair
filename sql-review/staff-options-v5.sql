-- Draft. Shared shop configuration, separate from booking backup schema.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE adore_owner_security.staff_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  assist_active boolean NOT NULL DEFAULT false
);
ALTER TABLE adore_owner_security.staff_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON adore_owner_security.staff_settings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE ON adore_owner_security.staff_settings TO service_role;
INSERT INTO adore_owner_security.staff_settings(singleton,assist_active) VALUES(true,false);
CREATE FUNCTION public.adore_owner_command_v5(p_action text,p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE enabled boolean; old_row public.bookings%ROWTYPE; staff text; gender_value text; service_value text;
BEGIN
  PERFORM pg_advisory_xact_lock(20260912,1);
  SELECT assist_active INTO STRICT enabled FROM adore_owner_security.staff_settings WHERE singleton;
  IF p_action='staff_settings_get' THEN
    RETURN jsonb_build_object('assist_active',enabled);
  ELSIF p_action='staff_settings_set' THEN
    IF jsonb_typeof(p->'assist_active') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'การตั้งค่าไม่ถูกต้อง' USING ERRCODE='22023';
    END IF;
    UPDATE adore_owner_security.staff_settings SET assist_active=(p->>'assist_active')::boolean WHERE singleton RETURNING assist_active INTO enabled;
    RETURN jsonb_build_object('assist_active',enabled);
  ELSIF p_action IN ('booking_create','booking_update','special_booking_create','direct_special_create') THEN
    staff:=p->>'stylist'; gender_value:=p->>'gender';
    IF p_action='booking_update' THEN
      SELECT * INTO old_row FROM public.bookings WHERE id::text=p->>'id';
      IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรายการจอง'; END IF;
      staff:=old_row.stylist;
    END IF;
    IF staff='Assist' AND NOT enabled AND
       (p_action<>'booking_update' OR (p->>'date')::date IS DISTINCT FROM old_row.date OR (p->>'time')::time IS DISTINCT FROM old_row.time) THEN
      RAISE EXCEPTION 'Assist พักการรับคิวอยู่ กรุณาเปิดใช้งานในตั้งค่าก่อน';
    END IF;
    IF staff='Bank' AND gender_value IN ('male','female') THEN
      -- Preserve historical service label on edit unless gender changes.
      service_value:=CASE WHEN p_action='booking_update' AND gender_value=old_row.gender AND coalesce(trim(old_row.service),'')<>'' THEN old_row.service
                          WHEN gender_value='male' THEN 'ตัดผมชาย' ELSE 'ตัดผมหญิง' END;
      p:=p||jsonb_build_object('service',service_value);
    END IF;
  END IF;
  RETURN public.adore_owner_command_v4(p_action,p);
END;
$$;
REVOKE ALL ON FUNCTION public.adore_owner_command_v5(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_owner_command_v5(text,jsonb) TO service_role;
COMMIT;
