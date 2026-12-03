-- Additive Phase 2 proposal. No production SQL executed. Old RPCs retained until verified cutover.
BEGIN;
CREATE FUNCTION public.adore_calendar_counts_v3()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(jsonb_object_agg(day::text,n),'{}'::jsonb)
 FROM (SELECT date AS day,count(*) AS n FROM public.bookings GROUP BY date) a;
$$;
CREATE FUNCTION public.adore_owner_command_v3(p_action text,p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 day date; slot time; duration int; staff text; kind_value text; start_m int; end_m int;
 minute_value numeric; rule_row public.adore_special_hours%ROWTYPE;
 before_row public.bookings%ROWTYPE; after_row public.bookings%ROWTYPE;
 affected jsonb; confirmation text; existing_id bigint; same_slot boolean:=false;
BEGIN
 PERFORM pg_advisory_xact_lock(20260912,1);
 IF p_action IN ('close','open') THEN
   day:=(p->>'date')::date;
   IF day IS NULL THEN RAISE EXCEPTION 'กรุณาเลือกวันที่'; END IF;
   IF p_action='close' THEN
     INSERT INTO public.closed_days(date) VALUES(day::text) ON CONFLICT(date) DO NOTHING;
   ELSE DELETE FROM public.closed_days WHERE date::date=day; END IF;
   RETURN jsonb_build_object('success',true);
 ELSIF p_action='hours_list' THEN
   day:=(p->>'date')::date;
   IF day IS NULL THEN RAISE EXCEPTION 'กรุณาเลือกวันที่'; END IF;
   RETURN jsonb_build_object('rules',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.stylist,r.start_min,r.id),'[]'::jsonb)
     FROM public.adore_special_hours r WHERE r.date=day),
     'shop_closed',EXISTS(SELECT 1 FROM public.closed_days WHERE date::date=day));
 ELSIF p_action IN ('hours_preview','hours_add') THEN
   day:=(p->>'date')::date; staff:=p->>'stylist'; kind_value:=p->>'kind';
   start_m:=(p->>'start_min')::int; end_m:=(p->>'end_min')::int;
   IF day IS NULL OR coalesce(staff,'') NOT IN ('Bank','Sindy','Assist') OR coalesce(kind_value,'') NOT IN ('closed','extra')
     OR start_m IS NULL OR end_m IS NULL OR start_m<0 OR end_m>1440 OR start_m>=end_m
     OR start_m%30<>0 OR end_m%30<>0 OR length(coalesce(p->>'note',''))>200 THEN
     RAISE EXCEPTION 'กรุณาตรวจสอบวันที่ ช่าง และช่วงเวลา';
   END IF;
   IF kind_value='extra' AND NOT(end_m<=780 OR start_m>1320) THEN
     RAISE EXCEPTION 'เปิดเพิ่มได้ก่อน 13:00 หรือหลัง 22:00 เท่านั้น กรุณาแยกช่วงเวลา';
   END IF;
   IF EXISTS(SELECT 1 FROM public.adore_special_hours r WHERE r.date=day AND r.stylist=staff AND r.start_min<end_m AND r.end_min>start_m) THEN
     RAISE EXCEPTION 'ช่วงนี้มีการตั้งค่าอยู่แล้ว กรุณายกเลิกรายการเดิมก่อน';
   END IF;
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id::text,'time',b.time::text,'name',b.name)
      ORDER BY b.time,b.id::text),'[]'::jsonb) INTO affected
   FROM public.bookings b WHERE b.date=day AND b.stylist=staff AND kind_value='closed'
     AND extract(epoch FROM b.time)/60>=start_m AND extract(epoch FROM b.time)/60<end_m;
   confirmation:=md5(jsonb_build_array(day,staff,kind_value,start_m,end_m,affected)::text);
   IF p_action='hours_preview' THEN RETURN jsonb_build_object('affected',affected,'confirm_token',confirmation); END IF;
   IF p->>'confirm_token' IS DISTINCT FROM confirmation THEN
     RAISE EXCEPTION 'รายการคิวเปลี่ยนแล้ว กรุณาตรวจสอบและยืนยันอีกครั้ง';
   END IF;
   INSERT INTO public.adore_special_hours(date,stylist,kind,start_min,end_min,note)
     VALUES(day,staff,kind_value,start_m,end_m,coalesce(p->>'note','')) RETURNING * INTO rule_row;
   RETURN to_jsonb(rule_row);
 ELSIF p_action='hours_delete' THEN
   DELETE FROM public.adore_special_hours WHERE id=(p->>'id')::uuid;
   RETURN jsonb_build_object('success',true);
 ELSIF p_action='booking_delete' THEN
   DELETE FROM public.bookings WHERE id::text=p->>'id' RETURNING * INTO before_row;
   IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรายการจอง'; END IF;
   RETURN jsonb_build_object('success',true);
 ELSIF p_action IN ('booking_create','booking_update','special_booking_create') THEN
   day:=(p->>'date')::date; slot:=(p->>'time')::time; duration:=(p->>'duration_minutes')::int;
   staff:=p->>'stylist';
   IF p_action='booking_update' THEN
     SELECT * INTO before_row FROM public.bookings WHERE id::text=p->>'id';
     IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรายการจอง'; END IF;
     existing_id:=before_row.id; staff:=before_row.stylist;
     same_slot:=day=before_row.date AND slot=before_row.time;
   END IF;
   IF day IS NULL OR slot IS NULL OR coalesce(staff,'') NOT IN ('Bank','Sindy','Assist') THEN
     RAISE EXCEPTION 'ข้อมูลวันที่ เวลา หรือช่างไม่ถูกต้อง';
   END IF;
   IF NOT same_slot THEN
     IF EXISTS(SELECT 1 FROM public.closed_days WHERE date::date=day) THEN RAISE EXCEPTION 'Shop closed'; END IF;
     minute_value:=extract(epoch FROM slot)/60;
     IF EXISTS(SELECT 1 FROM public.adore_special_hours r WHERE r.date=day AND r.stylist=staff AND r.kind='closed'
          AND minute_value>=r.start_min AND minute_value<r.end_min) THEN
       RAISE EXCEPTION 'ช่าง % ปิดรับคิวในเวลาที่เลือก กรุณาเลือกเวลาอื่นหรือช่างอื่น',staff;
     END IF;
     IF p_action='special_booking_create' THEN
       IF extract(second FROM slot)<>0 OR extract(minute FROM slot)::int%30<>0 THEN
         RAISE EXCEPTION 'กรุณาเลือกเวลาทุก 30 นาที';
       END IF;
       IF NOT EXISTS(SELECT 1 FROM public.adore_special_hours r WHERE r.date=day AND r.stylist=staff AND r.kind='extra'
          AND minute_value>=r.start_min AND minute_value<r.end_min) THEN
         RAISE EXCEPTION 'ช่วงพิเศษนี้ไม่ได้เปิดรับคิวแล้ว กรุณาโหลดสถานะใหม่';
       END IF;
     ELSIF NOT(minute_value BETWEEN 780 AND 1320 AND extract(minute FROM slot)=0 AND extract(second FROM slot)=0) THEN
       RAISE EXCEPTION 'เวลานอกเวลาปกติ กรุณาจองผ่านเมนูคิวพิเศษ';
     END IF;
   END IF;
   IF duration IS NULL OR duration<30 OR duration>600 OR duration%30<>0 OR coalesce(p->>'name','')=''
      OR coalesce(p->>'gender','') NOT IN ('male','female') THEN
     RAISE EXCEPTION 'ข้อมูลการจองไม่ครบหรือไม่ถูกต้อง';
   END IF;
   IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.stylist=staff AND b.id IS DISTINCT FROM existing_id
       AND tsrange(b.date+b.time,b.date+b.time+make_interval(mins=>b.duration_minutes),'[)')
         && tsrange(day+slot,day+slot+make_interval(mins=>duration),'[)')) THEN
     RAISE EXCEPTION 'ช่วงเวลานี้มีคิวหรือคำขอรออนุมัติทับซ้อนอยู่';
   END IF;
   IF p_action='booking_update' THEN
     UPDATE public.bookings SET date=day,time=slot,name=p->>'name',gender=p->>'gender',
       phone=p->>'phone',service=p->>'service',note=p->>'note',duration_minutes=duration
       WHERE id=existing_id RETURNING * INTO after_row;
   ELSE
     INSERT INTO public.bookings(date,time,stylist,name,gender,phone,service,note,duration_minutes)
       VALUES(day,slot,staff,p->>'name',p->>'gender',p->>'phone',p->>'service',p->>'note',duration)
       RETURNING * INTO after_row;
   END IF;
   RETURN to_jsonb(after_row)-'online_request_id';
 ELSIF p_action IN ('slots','request','approve','reject','public_close','public_open') THEN
   RAISE EXCEPTION 'ร้านใช้ระบบจัดการคิวภายในเท่านั้น';
 END IF;
 RAISE EXCEPTION 'ไม่รองรับคำสั่งนี้';
END;
$$;
REVOKE ALL ON FUNCTION public.adore_calendar_counts_v3() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.adore_owner_command_v3(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_calendar_counts_v3(),public.adore_owner_command_v3(text,jsonb) TO service_role;
COMMIT;
