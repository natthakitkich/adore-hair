-- Draft only: install before enabling OWNER_STAFF_POLICY. No UPDATE/DELETE of existing bookings.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.bookings ADD COLUMN sindy_overlap_confirmed boolean;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_sindy_overlap_confirmed_check CHECK (sindy_overlap_confirmed IS NOT TRUE OR stylist='Sindy');
ALTER TABLE adore_owner_security.booking_audit DROP CONSTRAINT booking_audit_changed_fields_check;
ALTER TABLE adore_owner_security.booking_audit ADD CONSTRAINT booking_audit_changed_fields_check CHECK (changed_fields <@ ARRAY['date','time','stylist','duration_minutes','name','phone','service','note','gender','is_special','online_request_id','sindy_overlap_confirmed']::text[]);
CREATE OR REPLACE FUNCTION adore_owner_security.capture_booking_audit_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE r public.bookings%ROWTYPE; fields text[]:='{}'; cutoff date;
BEGIN
  cutoff:=(clock_timestamp() AT TIME ZONE 'Asia/Bangkok')::date-60;
  IF TG_OP='DELETE' THEN r:=OLD; ELSE r:=NEW; END IF;
  -- No logs for bookings already outside retention; includes daily cron expiry.
  IF r.date<cutoff THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' THEN
    fields:=array_remove(ARRAY[
      CASE WHEN OLD.date IS DISTINCT FROM NEW.date THEN 'date' END,
      CASE WHEN OLD.time IS DISTINCT FROM NEW.time THEN 'time' END,
      CASE WHEN OLD.stylist IS DISTINCT FROM NEW.stylist THEN 'stylist' END,
      CASE WHEN OLD.duration_minutes IS DISTINCT FROM NEW.duration_minutes THEN 'duration_minutes' END,
      CASE WHEN OLD.name IS DISTINCT FROM NEW.name THEN 'name' END,
      CASE WHEN OLD.phone IS DISTINCT FROM NEW.phone THEN 'phone' END,
      CASE WHEN OLD.service IS DISTINCT FROM NEW.service THEN 'service' END,
      CASE WHEN OLD.note IS DISTINCT FROM NEW.note THEN 'note' END,
      CASE WHEN OLD.gender IS DISTINCT FROM NEW.gender THEN 'gender' END,
      CASE WHEN OLD.is_special IS DISTINCT FROM NEW.is_special THEN 'is_special' END,
      CASE WHEN OLD.sindy_overlap_confirmed IS DISTINCT FROM NEW.sindy_overlap_confirmed THEN 'sindy_overlap_confirmed' END
    ]::text[],NULL);
    IF cardinality(fields)=0 THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP='INSERT' AND r.sindy_overlap_confirmed IS TRUE THEN fields:=ARRAY['sindy_overlap_confirmed']; END IF;
  INSERT INTO adore_owner_security.booking_audit(booking_id,action,booking_date,booking_time,stylist,changed_fields)
  VALUES(r.id,TG_OP,r.date,r.time,r.stylist,fields);
  RETURN NULL; -- AFTER trigger; same transaction, audit write failure rolls back booking.
END;
$$;
CREATE FUNCTION public.adore_owner_command_v4(p_action text,p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 day date; slot time; duration int; staff text; kind_value text; start_m int; end_m int;
 minute_value numeric; rule_row public.adore_special_hours%ROWTYPE;
 before_row public.bookings%ROWTYPE; after_row public.bookings%ROWTYPE;
 affected jsonb; confirmation text; existing_id bigint; same_slot boolean:=false; unchanged_schedule boolean:=false; overlap_confirmed boolean:=false; span_start timestamp; span_end timestamp;
BEGIN
 PERFORM pg_advisory_xact_lock(20260912,1);
 IF p_action NOT IN ('booking_create','booking_update','special_booking_create','direct_special_create') THEN
   RETURN public.adore_owner_command_v3(p_action,p);
 ELSIF p_action IN ('booking_create','booking_update','special_booking_create','direct_special_create') THEN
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
   -- Preserve existing stored durations on metadata-only edits. A new or moved
   -- appointment or Bank gender correction must use the new scheduling rule.
   unchanged_schedule:=same_slot AND (staff<>'Bank' OR p->>'gender'=before_row.gender);
   IF staff='Bank' THEN
     duration:=CASE WHEN p->>'gender'='female' THEN 120 ELSE 60 END;
   ELSIF staff='Sindy' THEN duration:=60; END IF;
   IF unchanged_schedule THEN
     duration:=before_row.duration_minutes;
     overlap_confirmed:=before_row.sindy_overlap_confirmed;
   END IF;
   span_start:=day+slot; span_end:=span_start+make_interval(mins=>duration);
   IF NOT unchanged_schedule AND (p_action='direct_special_create' OR p_action='booking_update' AND before_row.is_special) AND (extract(epoch FROM slot)/60+duration>1440 OR extract(second FROM slot)<>0 OR extract(minute FROM slot)::int%30<>0) THEN
     RAISE EXCEPTION 'เวลานัดต้องเป็นทุก 30 นาทีและจบภายในวันเดียวกัน' USING ERRCODE='22023';
   END IF;
   IF NOT unchanged_schedule THEN
     IF EXISTS(SELECT 1 FROM public.closed_days WHERE date::date=day) THEN RAISE EXCEPTION 'Shop closed'; END IF;
     minute_value:=extract(epoch FROM slot)/60;
     IF EXISTS(SELECT 1 FROM public.adore_special_hours r WHERE r.stylist=staff AND r.kind='closed'
          AND (r.date+make_interval(mins=>r.start_min))<span_end AND (r.date+make_interval(mins=>r.end_min))>span_start) THEN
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
     ELSIF p_action<>'direct_special_create' AND NOT(p_action='booking_update' AND same_slot AND before_row.is_special) AND NOT(minute_value BETWEEN 780 AND 1320 AND extract(minute FROM slot)::int%30=0 AND extract(second FROM slot)=0) THEN
       RAISE EXCEPTION 'เวลานอกเวลาปกติ กรุณาจองผ่านเมนูคิวพิเศษ';
     END IF;
   END IF;
   IF duration IS NULL OR duration<30 OR duration>600 OR duration%30<>0 OR coalesce(trim(p->>'name'),'')='' OR coalesce(trim(p->>'service'),'')=''
      OR coalesce(p->>'gender','') NOT IN ('male','female') THEN
     RAISE EXCEPTION 'ข้อมูลการจองไม่ครบหรือไม่ถูกต้อง';
   END IF;
   IF NOT unchanged_schedule THEN
     -- The unique start index remains authoritative; never allow identical starts.
     IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.stylist=staff AND b.id IS DISTINCT FROM existing_id AND b.date=day AND b.time=slot) THEN
       RAISE EXCEPTION 'ช่างมีคิวเริ่มต้นในเวลานี้แล้ว กรุณาเลือกเวลาอื่น';
     END IF;
     -- Use existing recorded durations without silently changing historic bookings.
     SELECT coalesce(jsonb_agg(jsonb_build_array(b.id,b.date,b.time,b.duration_minutes) ORDER BY b.id),'[]'::jsonb)
       INTO affected FROM public.bookings b WHERE b.stylist=staff AND b.id IS DISTINCT FROM existing_id
       AND tsrange(b.date+b.time,b.date+b.time+make_interval(mins=>CASE WHEN b.stylist='Bank' AND b.gender='female' THEN greatest(b.duration_minutes,120) ELSE b.duration_minutes END),'[)') && tsrange(span_start,span_end,'[)');
     IF jsonb_array_length(affected)>0 THEN
       IF staff<>'Sindy' THEN RAISE EXCEPTION 'ช่วงเวลานี้มีคิวทับซ้อนอยู่'; END IF;
       confirmation:=md5(jsonb_build_array(day,slot,staff,existing_id,duration,p_action,affected)::text);
       IF p->>'overlap_token' IS DISTINCT FROM confirmation THEN
         RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='ช่วงนี้มีนัดของ Sindy อยู่แล้ว ต้องการยืนยันรับคิวแทรกหรือไม่?',DETAIL=confirmation;
       END IF;
       overlap_confirmed:=true;
     END IF;
   END IF;
   IF p_action='booking_update' THEN
     UPDATE public.bookings SET date=day,time=slot,name=p->>'name',gender=p->>'gender',
       phone=p->>'phone',service=p->>'service',note=p->>'note',duration_minutes=duration,sindy_overlap_confirmed=overlap_confirmed
       WHERE id=existing_id RETURNING * INTO after_row;
   ELSE
     INSERT INTO public.bookings(date,time,stylist,name,gender,phone,service,note,duration_minutes,is_special,sindy_overlap_confirmed)
       VALUES(day,slot,staff,p->>'name',p->>'gender',p->>'phone',p->>'service',p->>'note',duration,p_action='direct_special_create',overlap_confirmed)
       RETURNING * INTO after_row;
   END IF;
   RETURN to_jsonb(after_row)-'online_request_id';
 ELSIF p_action IN ('slots','request','approve','reject','public_close','public_open') THEN
   RAISE EXCEPTION 'ร้านใช้ระบบจัดการคิวภายในเท่านั้น';
 END IF;
 RAISE EXCEPTION 'ไม่รองรับคำสั่งนี้';
END;
$$;
REVOKE ALL ON FUNCTION public.adore_owner_command_v4(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.adore_owner_command_v4(text,jsonb) TO service_role;
COMMIT;
