-- V9 shared inbox: additive, no updates to existing bookings or sessions.
begin;
create table if not exists adore_owner_security.meta_connection_v9 (
 singleton boolean primary key default true check(singleton),
 encrypted text not null, generation uuid not null default gen_random_uuid(),
 page_id text not null, page_name text not null, instagram_name text,
 expires_at timestamptz not null, last_scan timestamptz, lease_until timestamptz, lease_id uuid,
 warnings jsonb not null default '[]'
);
create table if not exists adore_owner_security.meta_candidates_v9 (
 channel text not null check(channel in ('messenger','instagram')), conversation_id text not null,
 revision text not null, updated_at timestamptz not null, payload jsonb,
 state text not null default 'pending' check(state in ('pending','dismissed','booked')),
 booking_id bigint, resolved_at timestamptz, primary key(channel,conversation_id)
);
alter table adore_owner_security.meta_connection_v9 enable row level security;
alter table adore_owner_security.meta_candidates_v9 enable row level security;
revoke all on adore_owner_security.meta_connection_v9,adore_owner_security.meta_candidates_v9 from public,anon,authenticated;
grant select,insert,update,delete on adore_owner_security.meta_connection_v9,adore_owner_security.meta_candidates_v9 to service_role;
create or replace function public.adore_meta_shared_v9(p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path to pg_catalog,pg_temp as $$
declare c adore_owner_security.meta_connection_v9%rowtype; item jsonb; lease uuid; rows jsonb; n bigint;
begin
 -- Serialize shared status transitions, not regular booking operations.
 perform pg_advisory_xact_lock(20260912,9);
 select * into c from adore_owner_security.meta_connection_v9 where singleton;
 if p_action='connect' then
  if c.generation is not null and c.expires_at>now() then return jsonb_build_object('status',409);end if;
  delete from adore_owner_security.meta_connection_v9;
  if c.page_id is distinct from p->>'page_id' then delete from adore_owner_security.meta_candidates_v9; end if;
  insert into adore_owner_security.meta_connection_v9(encrypted,page_id,page_name,instagram_name,expires_at)
  values(p->>'encrypted',p->>'page_id',p->>'page_name',p->>'instagram_name',(p->>'expires_at')::timestamptz);
  return jsonb_build_object('status',200);
 elsif p_action='disconnect' then
  delete from adore_owner_security.meta_connection_v9;
  delete from adore_owner_security.meta_candidates_v9;
  return jsonb_build_object('status',200);
 elsif p_action='invalidate' then
  if c.generation::text=p->>'generation' then
   update adore_owner_security.meta_connection_v9 set expires_at=now(),lease_until=null,lease_id=null where singleton;
  end if;
  return jsonb_build_object('status',200);
 elsif p_action='status' then
  select count(*) into n from adore_owner_security.meta_candidates_v9 where state='pending' and updated_at>now()-interval '30 days';
  return jsonb_build_object('connected',coalesce(c.expires_at>now(),false),'page',c.page_name,'instagram',c.instagram_name,'last_scan',c.last_scan,'warnings',coalesce(c.warnings,'[]'),'count',case when c.expires_at>now() then n else null end);
 elsif p_action='claim' then
  if c.generation is null or c.expires_at<=now() then return jsonb_build_object('status',409);end if;
  if c.lease_until>now() or c.last_scan>now()-interval '60 seconds' then return jsonb_build_object('status',202);end if;
  lease:=gen_random_uuid();
  update adore_owner_security.meta_connection_v9 set lease_id=lease,lease_until=now()+interval '60 seconds' where singleton;
  return jsonb_build_object('status',200,'encrypted',c.encrypted,'generation',c.generation,'lease',lease);
 elsif p_action='publish' then
  if c.generation::text is distinct from p->>'generation' or c.lease_id::text is distinct from p->>'lease' then return jsonb_build_object('status',409);end if;
  if jsonb_typeof(p->'candidates') is distinct from 'array' or jsonb_array_length(p->'candidates')>40 then raise exception 'Invalid scan';end if;
  for item in select value from jsonb_array_elements(p->'candidates') loop
   insert into adore_owner_security.meta_candidates_v9(channel,conversation_id,revision,updated_at,payload)
   values(item->>'channel',item->>'conversation_id',item->>'revision',(item->>'updated_at')::timestamptz,item)
   on conflict(channel,conversation_id) do update set revision=excluded.revision,updated_at=excluded.updated_at,payload=excluded.payload,state='pending',booking_id=null,resolved_at=null
   where excluded.updated_at>adore_owner_security.meta_candidates_v9.updated_at and excluded.revision<>adore_owner_security.meta_candidates_v9.revision;
  end loop;
  delete from adore_owner_security.meta_candidates_v9 where updated_at<now()-interval '30 days';
  update adore_owner_security.meta_connection_v9 set last_scan=now(),lease_until=null,lease_id=null,warnings=coalesce(p->'warnings','[]') where singleton;
  return jsonb_build_object('status',200);
 elsif p_action='list' then
  if c.generation is null or c.expires_at<=now() then return jsonb_build_object('status',409,'candidates','[]'::jsonb);end if;
  select coalesce(jsonb_agg(payload order by updated_at desc),'[]') into rows from adore_owner_security.meta_candidates_v9 where state='pending' and updated_at>now()-interval '30 days';
  return jsonb_build_object('status',200,'candidates',rows,'warnings',c.warnings,'last_scan',c.last_scan);
 elsif p_action='dismiss' then
  if c.generation is null or c.expires_at<=now() then return jsonb_build_object('status',409);end if;
  update adore_owner_security.meta_candidates_v9 set state='dismissed',payload=null,resolved_at=now()
   where channel=p->>'channel' and conversation_id=p->>'conversation_id' and revision=p->>'revision' and state='pending';
  if not found then return jsonb_build_object('status',409);end if;
  return jsonb_build_object('status',200);
 end if;
 raise exception 'Invalid action' using errcode='22023';
end $$;

-- Atomic import uses exactly the existing validated booking command; rollback includes notification state.
create or replace function public.adore_meta_import_v9(p_channel text,p_conversation text,p_revision text,p jsonb,p_key text,p_browser text,p_platform text)
returns jsonb language plpgsql security invoker set search_path to pg_catalog,pg_temp as $$
declare row_data adore_owner_security.meta_candidates_v9%rowtype; result jsonb;
begin
 perform pg_advisory_xact_lock(20260912,9);
 if not exists(select 1 from adore_owner_security.meta_connection_v9 where singleton and expires_at>now()) then raise exception 'กรุณาเชื่อมต่อ Meta ใหม่';end if;
 select * into row_data from adore_owner_security.meta_candidates_v9 where channel=p_channel and conversation_id=p_conversation for update;
 if not found or row_data.revision is distinct from p_revision or row_data.state<>'pending' or row_data.updated_at<=now()-interval '30 days' then raise exception 'รายการนี้ถูกจัดการแล้ว กรุณาโหลดใหม่';end if;
 -- V8 acquires the session lock then the existing booking lock. Preserve that lock order.
 if (public.adore_device_v8(p_key,p_browser,p_platform,'bind')->>'status') is distinct from '200' then raise exception 'Invalid session' using errcode='28000';end if;
 perform pg_advisory_xact_lock(20260912,1);
 if exists(select 1 from public.bookings b where b.date=(p->>'date')::date and
  ((nullif(p->>'phone','') is not null and adore_owner_security.normal_phone_v8(b.phone)=adore_owner_security.normal_phone_v8(p->>'phone'))
   or lower(btrim(b.name))=lower(btrim(p->>'name')))) then
   raise exception 'พบคิวลูกค้าที่อาจซ้ำในวันเดียวกัน กรุณาตรวจสอบคิวเดิม';
 end if;
 result:=public.adore_owner_command_v8('booking_create',p,p_key,p_browser,p_platform);
 if result->>'id' is null then raise exception 'Booking ID missing';end if;
 update adore_owner_security.meta_candidates_v9 set state='booked',booking_id=(result->>'id')::bigint,payload=null,resolved_at=now()
 where channel=p_channel and conversation_id=p_conversation;
 return jsonb_build_object('booking_id',result->>'id');
end $$;
revoke all on function public.adore_meta_shared_v9(text,jsonb),public.adore_meta_import_v9(text,text,text,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.adore_meta_shared_v9(text,jsonb),public.adore_meta_import_v9(text,text,text,jsonb,text,text,text) to service_role;
commit;
