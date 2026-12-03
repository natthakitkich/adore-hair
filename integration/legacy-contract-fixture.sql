-- TEST FIXTURE ONLY: models the original owner booking lock and overlap contract.
-- Not a copy or replacement of the private production functions.
CREATE FUNCTION public.fixture_regular_booking(p jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d date := (p->>'date')::date; t time := (p->>'time')::time; mins int := (p->>'duration_minutes')::int;
BEGIN
  PERFORM pg_advisory_xact_lock(20260912,1);
  IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.stylist=p->>'stylist'
    AND tsrange(b.date+b.time,b.date+b.time+make_interval(mins=>b.duration_minutes),'[)')
      && tsrange(d+t,d+t+make_interval(mins=>mins),'[)'))
    OR EXISTS (SELECT 1 FROM public.online_requests r WHERE r.status='pending' AND r.stylist=p->>'stylist'
      AND tsrange(r.date+r.time,r.date+r.time+make_interval(mins=>r.duration_minutes),'[)')
      && tsrange(d+t,d+t+make_interval(mins=>mins),'[)')) THEN
    RETURN 409;
  END IF;
  INSERT INTO public.bookings(date,time,stylist,name,phone,gender,service,note,duration_minutes,is_special)
  VALUES(d,t,p->>'stylist',p->>'name','',p->>'gender','Fixture',p->>'note',mins,false);
  RETURN 201;
END $$;
REVOKE ALL ON FUNCTION public.fixture_regular_booking(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fixture_regular_booking(jsonb) TO service_role;

-- Two extra backup tables, reconstructed using schema metadata only.
CREATE TABLE public.booking_legacy(id bigint PRIMARY KEY,date date NOT NULL,category text,name text,phone text,service text,note text,created_at timestamptz,time text);
CREATE TABLE public.public_closed_days(date date PRIMARY KEY);
ALTER TABLE public.booking_legacy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_closed_days ENABLE ROW LEVEL SECURITY;
INSERT INTO public.booking_legacy(id,date,category,name,service,note,time)
VALUES(1,'2030-01-07','Fixture','Fixture legacy','Fixture','Fixture note','13:00');
INSERT INTO public.public_closed_days VALUES('2030-01-08');
