-- PROPOSAL ONLY: separate, additive RPC. Existing functions are not replaced.
-- Keep direct-booking semantics: no extra-hours rule required, check closure
-- at start of slot, preserve historical pending conflicts and same-day limit.
BEGIN;
CREATE FUNCTION public.adore_direct_special_v1(p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  d date := (p->>'date')::date;
  tm time := (p->>'time')::time;
  dur integer := (p->>'duration_minutes')::integer;
  st text := p->>'stylist';
  slot_start integer;
  block_row public.adore_special_hours%ROWTYPE;
  created public.bookings%ROWTYPE;
BEGIN
  IF d IS NULL OR tm IS NULL OR dur IS NULL OR dur < 30 OR dur > 600 OR dur % 30 <> 0
    OR st IS NULL OR st NOT IN ('Bank','Sindy','Assist')
    OR coalesce(trim(p->>'name'),'') = '' OR length(p->>'name') > 100
    OR coalesce(p->>'gender','') NOT IN ('male','female')
    OR length(coalesce(p->>'phone','')) > 20 OR length(coalesce(p->>'service','')) > 200
    OR length(coalesce(p->>'note','')) > 2000 THEN
    RAISE EXCEPTION 'Invalid booking' USING ERRCODE='22023';
  END IF;
  slot_start := extract(hour FROM tm)::integer*60 + extract(minute FROM tm)::integer;
  IF slot_start+dur > 1440 THEN
    RETURN jsonb_build_object('status',400,'error','เวลานัดต้องจบภายในวันเดียวกัน');
  END IF;
  -- Same transaction lock as adore_command and adore_owner_command.
  PERFORM pg_advisory_xact_lock(20260912, 1);
  IF EXISTS(SELECT 1 FROM public.closed_days c WHERE c.date::date=d) THEN
    RETURN jsonb_build_object('status',403,'error','ร้านปิดทั้งวัน ต้องเปิดร้านก่อนจึงจะเพิ่มคิวใหม่ได้');
  END IF;
  SELECT * INTO block_row FROM public.adore_special_hours r
    WHERE r.date=d AND r.kind='closed' AND r.stylist=st
      AND slot_start>=r.start_min AND slot_start<r.end_min ORDER BY r.start_min,r.id LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('status',409,'error','ช่วงเวลานี้ถูกปิดคิวไว้','code','STYLIST_BLOCKED',
      'block',jsonb_build_object('id',block_row.id,'start_min',block_row.start_min,
      'end_min',block_row.end_min,'note',nullif(block_row.note,'')));
  END IF;
  -- Preserve existing direct endpoint's same-date overlap checks.
  IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.date=d AND b.stylist=st
      AND d + tm < b.date + b.time + make_interval(mins=>b.duration_minutes)
      AND b.date + b.time < d + tm + make_interval(mins=>dur))
    OR EXISTS(SELECT 1 FROM public.online_requests r WHERE r.date=d AND r.stylist=st AND r.status='pending'
      AND d + tm < r.date + r.time + make_interval(mins=>r.duration_minutes)
      AND r.date + r.time < d + tm + make_interval(mins=>dur)) THEN
    RETURN jsonb_build_object('status',409,'error','ช่วงเวลานี้มีคิวอยู่แล้ว กรุณาเลือกเวลาอื่น','code','BOOKING_CONFLICT');
  END IF;
  INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service,note,duration_minutes,is_special)
  VALUES(d,tm,st,trim(p->>'name'),coalesce(p->>'phone',''),p->>'gender',coalesce(p->>'service',''),nullif(trim(p->>'note'),''),dur,true)
  RETURNING * INTO created;
  RETURN jsonb_build_object('status',201,'booking',to_jsonb(created));
END;
$$;
REVOKE ALL ON FUNCTION public.adore_direct_special_v1(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adore_direct_special_v1(jsonb) TO service_role;
COMMIT;
