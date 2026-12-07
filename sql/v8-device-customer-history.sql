-- V8: additive, service-role-only. Install before enabling OWNER_DEVICE_HISTORY_V8.
begin;
create table if not exists adore_owner_security.device_registry_v8 (
 id uuid primary key default gen_random_uuid(),
 browser_key text unique not null check (browser_key ~ '^[0-9a-f]{64}$'),
 platform text not null check (length(platform) between 1 and 80),
 device_name text check (length(device_name)<=100),
 owner_name text check (length(owner_name)<=100),
 model text check (length(model)<=100),
 first_seen timestamptz not null default now(),
 last_seen timestamptz not null default now()
);
alter table adore_owner_security.owner_sessions add column if not exists device_v8 uuid references adore_owner_security.device_registry_v8(id);
-- Minimum privilege for binding an existing authenticated session; never modify its key or expiry.
grant update(device_v8) on adore_owner_security.owner_sessions to service_role;
create table if not exists adore_owner_security.booking_history_v8 (
 id bigint generated always as identity primary key,
 legacy_id bigint unique,
 booking_id bigint not null,
 event_at timestamptz not null default clock_timestamp(),
 action text not null check(action in ('INSERT','UPDATE','DELETE')),
 booking_date date not null,
 booking_time time not null,
 stylist text not null,
 customer_name text,
 service text,
 changed_fields text[] not null default '{}',
 before_data jsonb,
 after_data jsonb,
 device_id uuid,
 device_name text,
 owner_name text,
 model text,
 platform text
);
alter table adore_owner_security.device_registry_v8 enable row level security;
alter table adore_owner_security.booking_history_v8 enable row level security;
revoke all on adore_owner_security.device_registry_v8,adore_owner_security.booking_history_v8 from public,anon,authenticated;
grant select,insert,update on adore_owner_security.device_registry_v8 to service_role;
grant select,insert on adore_owner_security.booking_history_v8 to service_role;
grant usage,select on sequence adore_owner_security.booking_history_v8_id_seq to service_role;
-- Retain currently available legacy metadata without inventing past device/customer identity.
insert into adore_owner_security.booking_history_v8(legacy_id,booking_id,event_at,action,booking_date,booking_time,stylist,changed_fields)
select id,booking_id,event_at,action,booking_date,booking_time,stylist,changed_fields
from adore_owner_security.booking_audit order by id on conflict(legacy_id) do nothing;

create or replace function public.adore_device_v8(p_key text,p_browser text,p_platform text,p_action text,p_id uuid default null,p_name text default null,p_owner text default null,p_model text default null)
returns jsonb language plpgsql security invoker set search_path to pg_catalog,pg_temp as $$
declare s adore_owner_security.owner_sessions%rowtype; d uuid; rows jsonb;
begin
 if p_key is null or p_key !~ '^[0-9a-f]{64}$' or p_browser is null or p_browser !~ '^[0-9a-f]{64}$'
 or p_platform is null or length(p_platform) not between 1 and 80 or p_action is null or p_action not in ('bind','list','rename','register') then
  raise exception 'Invalid device input' using errcode='22023'; end if;
 select * into s from adore_owner_security.owner_sessions where session_key=p_key and expires_at>clock_timestamp() for update;
 if not found then return jsonb_build_object('status',401); end if;
 d:=s.device_v8;
 if d is null then
  insert into adore_owner_security.device_registry_v8(browser_key,platform)
  values(p_browser,p_platform) on conflict(browser_key) do update set last_seen=clock_timestamp() returning id into d;
  update adore_owner_security.owner_sessions set device_v8=d where id=s.id;
 else
  update adore_owner_security.device_registry_v8 set last_seen=clock_timestamp() where id=d and last_seen<clock_timestamp()-interval '1 minute';
 end if;
 if p_action='register' then
  if p_name is null or length(btrim(p_name)) not between 1 and 100 or length(coalesce(p_owner,''))>100 or length(coalesce(p_model,''))>100 then
   raise exception 'Invalid device name' using errcode='22023'; end if;
  -- Current authenticated session only; repeated requests cannot overwrite an existing registration.
  update adore_owner_security.device_registry_v8
   set device_name=btrim(p_name),owner_name=nullif(btrim(p_owner),''),model=nullif(btrim(p_model),'')
   where id=d and nullif(btrim(device_name),'') is null;
 end if;
 if p_action='rename' then
  if p_id is null or p_name is null or length(btrim(p_name)) not between 1 and 100 or length(coalesce(p_owner,''))>100 or length(coalesce(p_model,''))>100 then
   raise exception 'Invalid name' using errcode='22023'; end if;
  select device_v8 into d from adore_owner_security.owner_sessions where id=p_id and expires_at>clock_timestamp();
  if d is null then return jsonb_build_object('status',404); end if;
  update adore_owner_security.device_registry_v8 set device_name=nullif(btrim(p_name),''),owner_name=nullif(btrim(p_owner),''),model=nullif(btrim(p_model),'') where id=d;
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'label',x.label,'current',x.session_key=p_key,'issued_at',x.issued_at,'expires_at',x.expires_at,
   'device_id',r.id,'device_name',r.device_name,'owner_name',r.owner_name,'model',r.model,'platform',coalesce(r.platform,x.label),'first_seen',r.first_seen,'last_seen',r.last_seen) order by x.issued_at desc),'[]'::jsonb)
  into rows from adore_owner_security.owner_sessions x left join adore_owner_security.device_registry_v8 r on r.id=x.device_v8 where x.expires_at>clock_timestamp();
  return jsonb_build_object('status',200,'devices',rows);
 end if;
 select jsonb_build_object('status',200,'device_id',r.id,'device_name',r.device_name,'owner_name',r.owner_name,'model',r.model,'platform',r.platform,
 'registration_required',nullif(btrim(r.device_name),'') is null) into rows
 from adore_owner_security.device_registry_v8 r where r.id=d;
 return rows;
end $$;

-- Only store booking fields relevant to auditing, never notes, raw phone, slips, or session tokens.
create or replace function adore_owner_security.booking_snapshot_v8(p_id bigint)
returns jsonb language sql stable security invoker set search_path to pg_catalog,pg_temp as $$
 select jsonb_build_object('date',b.date,'time',b.time,'stylist',b.stylist,'name',b.name,'service',b.service,'gender',b.gender,
 'duration_minutes',b.duration_minutes,'is_special',b.is_special,'deposit_status',d.status,'deposit_amount_satang',d.amount_satang,'has_slip',d.slip_jpeg is not null)
 from public.bookings b left join adore_owner_security.sindy_deposits d on d.booking_id=b.id where b.id=p_id
$$;

-- V7 retains all existing business rules. The write and its audit commit or roll back together.
create or replace function public.adore_owner_command_v8(p_action text,p jsonb,p_key text,p_browser text,p_platform text)
returns jsonb language plpgsql security invoker set search_path to pg_catalog,pg_temp as $$
declare registration jsonb; device adore_owner_security.device_registry_v8%rowtype; old_b public.bookings%rowtype; new_b public.bookings%rowtype;
 old_data jsonb; new_data jsonb; details jsonb; result jsonb; booking_id_value bigint; operation text; fields text[]:='{}';
begin
 if p_action is null or p_action not in ('booking_create','booking_update','booking_delete','special_booking_create','direct_special_create') then
 raise exception 'Invalid booking action' using errcode='22023'; end if;
 registration:=public.adore_device_v8(p_key,p_browser,p_platform,'bind');
 if registration->>'status'<>'200' then raise exception 'Invalid session' using errcode='28000'; end if;
 select * into strict device from adore_owner_security.device_registry_v8 where id=(registration->>'device_id')::uuid;
 perform pg_advisory_xact_lock(20260912,1);
 if p_action in ('booking_update','booking_delete') then
  booking_id_value:=(p->>'id')::bigint;
  select * into old_b from public.bookings where id=booking_id_value;
  old_data:=adore_owner_security.booking_snapshot_v8(booking_id_value);
 end if;
 result:=public.adore_owner_command_v7(p_action,p);
 if p_action='booking_delete' then
  operation:='DELETE'; details:=old_data;
 elsif p_action='booking_update' then
  operation:='UPDATE'; new_data:=adore_owner_security.booking_snapshot_v8(booking_id_value); details:=new_data;
  select * into new_b from public.bookings where id=booking_id_value;
  select coalesce(array_agg(k order by k),'{}') into fields from jsonb_object_keys(coalesce(old_data,'{}')||coalesce(new_data,'{}')) k where old_data->k is distinct from new_data->k;
  if old_b.phone is distinct from new_b.phone then fields:=array_append(fields,'phone'); end if;
  if old_b.note is distinct from new_b.note then fields:=array_append(fields,'note'); end if;
  if p->'deposit' ? 'slip_jpeg' then fields:=array_append(fields,'slip'); end if;
 else
  operation:='INSERT'; booking_id_value:=(result->>'id')::bigint;
  new_data:=adore_owner_security.booking_snapshot_v8(booking_id_value); details:=new_data;
 end if;
 if details is null then raise exception 'Missing audit snapshot'; end if;
 insert into adore_owner_security.booking_history_v8(booking_id,action,booking_date,booking_time,stylist,customer_name,service,changed_fields,before_data,after_data,device_id,device_name,owner_name,model,platform)
 values(booking_id_value,operation,(details->>'date')::date,(details->>'time')::time,details->>'stylist',details->>'name',details->>'service',fields,old_data,new_data,device.id,device.device_name,device.owner_name,device.model,device.platform);
 return result;
end $$;

create or replace function public.adore_booking_history_v8(p_before_id bigint default null)
returns jsonb language sql stable security invoker set search_path to pg_catalog,pg_temp as $$
 with page as (select * from adore_owner_security.booking_history_v8 where p_before_id is null or id<p_before_id order by id desc limit 50)
 select jsonb_build_object('events',coalesce(jsonb_agg((to_jsonb(page)-'legacy_id')||jsonb_build_object('id',id::text,'booking_id',booking_id::text) order by id desc),'[]'::jsonb),
 'next_cursor',case when count(*)=50 then min(id)::text else null end) from page
$$;

create or replace function adore_owner_security.normal_phone_v8(p_phone text)
returns text language sql immutable security invoker set search_path to pg_catalog,pg_temp as $$
 with cleaned as (select regexp_replace(btrim(coalesce(p_phone,'')),'[[:space:]().-]','','g') n),
 canonical as (select case when n ~ '^(\+66|0066|66)[1-9][0-9]{7,8}$' then '0'||regexp_replace(n,'^(\+66|0066|66)','') else n end n from cleaned)
 select case when n ~ '^0[1-9][0-9]{7,8}$' then n else null end from canonical
$$;
create index if not exists adore_bookings_normal_phone_v8 on public.bookings(adore_owner_security.normal_phone_v8(phone));

-- Shared/reassigned numbers may represent multiple people. Return matching booking facts,
-- not an asserted customer identity or a confirmed visit. Exclude deleted bookings.
create or replace function public.adore_customer_history_v8(p_phone text)
returns jsonb language sql stable security invoker set search_path to pg_catalog,pg_temp as $$
 with matched as (select id,date,time,name,stylist,service from public.bookings
 where adore_owner_security.normal_phone_v8(p_phone) is not null
 and adore_owner_security.normal_phone_v8(phone)=adore_owner_security.normal_phone_v8(p_phone)),
 recent as (select * from matched order by date desc,time desc,id desc limit 10),
 services as (select service,count(*) n from matched where nullif(btrim(service),'') is not null group by service order by n desc,service limit 3)
 select jsonb_build_object('count',(select count(*) from matched),
 'bookings',coalesce((select jsonb_agg(to_jsonb(recent)||jsonb_build_object('id',id::text) order by date desc,time desc,id desc) from recent),'[]'::jsonb),
 'services',coalesce((select jsonb_agg(to_jsonb(services) order by n desc,service) from services),'[]'::jsonb))
$$;
revoke all on function public.adore_device_v8(text,text,text,text,uuid,text,text,text),public.adore_owner_command_v8(text,jsonb,text,text,text),public.adore_booking_history_v8(bigint),public.adore_customer_history_v8(text) from public,anon,authenticated;
grant execute on function public.adore_device_v8(text,text,text,text,uuid,text,text,text),public.adore_owner_command_v8(text,jsonb,text,text,text),public.adore_booking_history_v8(bigint),public.adore_customer_history_v8(text) to service_role;
revoke all on function adore_owner_security.booking_snapshot_v8(bigint),adore_owner_security.normal_phone_v8(text) from public,anon,authenticated;
grant execute on function adore_owner_security.booking_snapshot_v8(bigint),adore_owner_security.normal_phone_v8(text) to service_role;
commit;
