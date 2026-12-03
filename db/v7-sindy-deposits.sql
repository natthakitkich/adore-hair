-- V7 proposal. Apply only after explicit release approval and backup/retention review.
-- Additive, rollback-compatible with V6.1. No update/backfill of historical bookings.
BEGIN;
CREATE TABLE IF NOT EXISTS adore_owner_security.sindy_deposits (
  booking_id bigint PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('none','pending','paid')),
  amount_satang bigint NOT NULL CHECK (amount_satang BETWEEN 0 AND 100000000),
  slip_jpeg bytea,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status='none' AND amount_satang=0) OR (status IN ('pending','paid') AND amount_satang>0)),
  CHECK (slip_jpeg IS NULL OR (status='paid' AND octet_length(slip_jpeg) BETWEEN 4 AND 512000))
);
ALTER TABLE adore_owner_security.sindy_deposits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON adore_owner_security.sindy_deposits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON adore_owner_security.sindy_deposits TO service_role;

CREATE OR REPLACE FUNCTION public.adore_owner_command_v7(p_action text, p jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','pg_temp' AS $$
DECLARE
  result jsonb;
  dep jsonb;
  booking_id_value bigint;
  staff text;
  st text;
  amt bigint;
  img bytea;
  old_img bytea;
BEGIN
  -- Same advisory lock used by V4/V5. A failed deposit write rolls back booking writes too.
  IF p_action='deposit_list' THEN
    RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('booking_id',d.booking_id,'status',d.status,'amount_satang',d.amount_satang,'has_slip',d.slip_jpeg IS NOT NULL,'updated_at',d.updated_at)),'[]'::jsonb)
      FROM adore_owner_security.sindy_deposits d JOIN public.bookings b ON b.id=d.booking_id
      WHERE b.stylist='Sindy' AND b.date=(p->>'date')::date);
  ELSIF p_action='deposit_slip' THEN
    SELECT d.slip_jpeg INTO img FROM adore_owner_security.sindy_deposits d JOIN public.bookings b ON b.id=d.booking_id
      WHERE b.stylist='Sindy' AND b.id=(p->>'id')::bigint;
    RETURN CASE WHEN img IS NULL THEN NULL ELSE jsonb_build_object('jpeg',encode(img,'base64')) END;
  END IF;
  PERFORM pg_advisory_xact_lock(20260912,1);
  -- V6 never permits a new overlap, even if an old caller supplies a token.
  result:=public.adore_owner_command_v5(p_action,p-'deposit'-'overlap_token');
  IF p_action NOT IN ('booking_create','booking_update','special_booking_create','direct_special_create') OR NOT (p ? 'deposit') THEN RETURN result; END IF;
  dep:=p->'deposit'; booking_id_value:=(result->>'id')::bigint; staff:=result->>'stylist';
  IF staff IS DISTINCT FROM 'Sindy' THEN RAISE EXCEPTION 'ระบบมัดจำรองรับเฉพาะ Sindy' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(dep) IS DISTINCT FROM 'object' OR jsonb_typeof(dep->'status') IS DISTINCT FROM 'string' OR jsonb_typeof(dep->'amount_satang') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'ข้อมูลมัดจำไม่ถูกต้อง' USING ERRCODE='22023'; END IF;
  st:=dep->>'status'; amt:=(dep->>'amount_satang')::bigint;
  IF st NOT IN ('none','pending','paid') OR amt NOT BETWEEN 0 AND 100000000 OR (st='none' AND amt<>0) OR (st<>'none' AND amt<=0) THEN RAISE EXCEPTION 'ยอดมัดจำหรือสถานะไม่ถูกต้อง' USING ERRCODE='22023'; END IF;
  SELECT d.slip_jpeg INTO old_img FROM adore_owner_security.sindy_deposits d WHERE d.booking_id=booking_id_value;
  img:=old_img;
  IF dep ? 'slip_jpeg' AND dep ? 'remove_slip' AND (dep->>'remove_slip')='true' THEN RAISE EXCEPTION 'เลือกเปลี่ยนหรือลบสลิปเพียงอย่างเดียว' USING ERRCODE='22023'; END IF;
  IF dep ? 'slip_jpeg' THEN
    IF st<>'paid' OR jsonb_typeof(dep->'slip_jpeg') IS DISTINCT FROM 'string' OR length(dep->>'slip_jpeg')>682668 THEN RAISE EXCEPTION 'ไฟล์สลิปไม่ถูกต้อง' USING ERRCODE='22023'; END IF;
    img:=decode(dep->>'slip_jpeg','base64');
    IF octet_length(img) NOT BETWEEN 4 AND 512000 OR substring(img from 1 for 3)<>decode('ffd8ff','hex') OR substring(img from octet_length(img)-1 for 2)<>decode('ffd9','hex') THEN RAISE EXCEPTION 'รองรับเฉพาะ JPEG' USING ERRCODE='22023'; END IF;
  ELSIF dep->>'remove_slip'='true' THEN img:=NULL;
  END IF;
  IF st<>'paid' AND img IS NOT NULL THEN RAISE EXCEPTION 'กรุณายืนยันลบสลิปเดิมก่อนเปลี่ยนสถานะ' USING ERRCODE='22023'; END IF;
  INSERT INTO adore_owner_security.sindy_deposits(booking_id,status,amount_satang,slip_jpeg)
    VALUES(booking_id_value,st,amt,img)
    ON CONFLICT (booking_id) DO UPDATE SET status=EXCLUDED.status,amount_satang=EXCLUDED.amount_satang,slip_jpeg=EXCLUDED.slip_jpeg,updated_at=now();
  RETURN result||jsonb_build_object('deposit',jsonb_build_object('status',st,'amount_satang',amt,'has_slip',img IS NOT NULL));
END;
$$;
REVOKE ALL ON FUNCTION public.adore_owner_command_v7(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adore_owner_command_v7(text,jsonb) TO service_role;
COMMIT;
