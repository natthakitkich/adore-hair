import { normalizeDeposit } from './lib/sindy-deposit.js';
import { normalizeSearch, findSlots, addDays } from './lib/free-slots.js';
import express from 'express';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  createHmac,
  randomBytes,
  timingSafeEqual
} from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createPinGuard, isFourDigitPin } from './lib/pin-auth.js';
import { parseTrustedProxies } from './lib/trusted-proxy.js';
import { createManagedSessions, deviceLabel } from './lib/managed-sessions.js';
import { securityHeaders } from './lib/security-headers.js';
import { metaSettings, makeMetaInbox } from './lib/meta-inbox-v9.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const app = express();
const PORT = Number(process.env.PORT || 3000);

const APP_URL = new URL(
  process.env.APP_URL || 'http://localhost:3000'
);

const META_INBOX = metaSettings(process.env,APP_URL);
const metaStore=(action,p={})=>db(supabase.rpc('adore_meta_shared_v9',{p_action:action,p}));
const metaInbox=makeMetaInbox({settings:META_INBOX,store:metaStore});
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '';
const OWNER_PIN = process.env.OWNER_PIN || '';
const PIN_MODE = OWNER_PIN !== '';
const ATOMIC_SPECIAL = process.env.ATOMIC_SPECIAL_BOOKING === 'true';
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const MANAGED_SESSIONS = process.env.MANAGED_OWNER_SESSIONS === 'true';
const BOOKING_AUDIT = process.env.OWNER_BOOKING_AUDIT === 'true';
const SCHEMA_V3 = process.env.OWNER_SCHEMA_V3 === 'true';
const STAFF_POLICY = SCHEMA_V3 && process.env.OWNER_STAFF_POLICY === 'true';
const STAFF_OPTIONS = STAFF_POLICY && process.env.OWNER_STAFF_OPTIONS === 'true';
const DEVICE_VERIFY = MANAGED_SESSIONS && PIN_MODE && process.env.OWNER_DEVICE_VERIFY === 'true';
const MANAGED_SECONDS = 30 * 24 * 60 * 60;

// จำการเข้าสู่ระบบ 365 วัน
// ต่ออายุเมื่อมีการใช้งานและผ่านการต่ออายุครั้งก่อนอย่างน้อย 1 วัน
const SESSION_SECONDS = 365 * 24 * 60 * 60;
const SESSION_RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

if (
  !process.env.SUPABASE_URL ||
  !process.env.SUPABASE_SERVICE_ROLE_KEY ||
  OWNER_PASSWORD.length < 12 ||
  SESSION_SECRET.length < 32
) {
  throw new Error(
    'กรุณาตั้งค่า Supabase, OWNER_PASSWORD อย่างน้อย 12 ตัว ' +
    'และ SESSION_SECRET อย่างน้อย 32 ตัว'
  );
}

if (PIN_MODE && !isFourDigitPin(OWNER_PIN)) {
  throw new Error('OWNER_PIN ต้องเป็นตัวเลข 4 หลัก');
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

const checkPin = PIN_MODE ? createPinGuard({
  pin: OWNER_PIN,
  secret: SESSION_SECRET,
  accountAttempt: (client, matches) => db(supabase.rpc('adore_pin_attempt_v1', {
    p_client: client,
    p_matches: matches
  }))
}) : null;

const managed = MANAGED_SESSIONS ? createManagedSessions({
  secret: SESSION_SECRET,
  rpc: (args) => db(supabase.rpc('adore_owner_session_v1', args))
}) : null;

app.disable('x-powered-by');
app.set('trust proxy', parseTrustedProxies(process.env.TRUSTED_PROXY_CIDRS || ''));

app.use((req, res, next) => {
  for (const [name, value] of Object.entries(securityHeaders(APP_URL.protocol === 'https:'))) res.setHeader(name, value);

  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (
      req.path !== '/line/webhook' &&
      req.headers.origin &&
      req.headers.origin !== APP_URL.origin
    ) {
      return res.status(403).json({
        error: 'Origin ไม่ถูกต้อง'
      });
    }
  }

  next();
});

app.use(express.json({limit: '1mb'}));

// Liveness only: no Supabase access, session renewal, or customer information.
app.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ status: 'ok' });
});

function same(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));

  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

function sign(value) {
  return createHmac('sha256', SESSION_SECRET)
    .update(value)
    .digest('hex');
}

function hasSession(req) {
  const raw = (req.headers.cookie || '')
    .split(';')
    .map(x => x.trim())
    .find(x => x.startsWith('adore_session='))
    ?.slice('adore_session='.length);

  if (!raw) return false;

  const [expires, nonce, signature] = raw.split('.');

  if (!expires || !nonce || !signature) return false;
  if (!Number.isFinite(Number(expires))) return false;
  if (Number(expires) <= Date.now()) return false;

  if (!same(signature, sign(`${expires}.${nonce}`))) {
    return false;
  }

  return {
    expires: Number(expires),
    nonce
  };
}

function cookie(value, seconds) {
  return [
    `adore_session=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${seconds}`,
    APP_URL.protocol === 'https:' ? 'Secure' : ''
  ].filter(Boolean).join('; ');
}

async function owner(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');

  if (MANAGED_SESSIONS) {
    try {
      const session = await managed.check(req.headers.cookie);
      if (!session) return res.status(401).json({error:'กรุณาเข้าสู่ระบบเจ้าของร้าน'});
      req.managedSession = session;
      return next();
    } catch {
      return res.status(503).json({error:'ระบบตรวจสอบการเข้าสู่ระบบไม่พร้อมใช้งาน'});
    }
  }

  const session = hasSession(req);

  if (!session) {
    return res.status(401).json({
      error: 'กรุณาเข้าสู่ระบบเจ้าของร้าน'
    });
  }

  // ต่ออายุอัตโนมัติ รวมถึงเซสชันเดิมที่ยังไม่หมดอายุ
  if (
    session.expires - Date.now() <=
    SESSION_SECONDS * 1000 - SESSION_RENEW_AFTER_MS
  ) {
    const value =
      `${Date.now() + SESSION_SECONDS * 1000}.${session.nonce}`;

    res.setHeader(
      'Set-Cookie',
      cookie(`${value}.${sign(value)}`, SESSION_SECONDS)
    );
  }

  next();
}

function problem(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

const route = fn => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

// จำกัดความถี่
const rateBuckets = new Map();

function limit(label, maximum, milliseconds) {
  return (req, res, next) => {
    const key = `${label}:${req.ip}`;
    const now = Date.now();
    let item = rateBuckets.get(key);

    if (!item || item.until <= now) {
      item = {
        count: 0,
        until: now + milliseconds
      };

      rateBuckets.set(key, item);
    }

    item.count += 1;

    if (item.count > maximum) {
      res.setHeader(
        'Retry-After',
        String(Math.ceil((item.until - now) / 1000))
      );

      return res.status(429).json({
        error: 'ทำรายการถี่เกินไป กรุณารอสักครู่'
      });
    }

    next();
  };
}

setInterval(() => {
  const now = Date.now();

  for (const [key, item] of rateBuckets) {
    if (item.until <= now) {
      rateBuckets.delete(key);
    }
  }
}, 60000).unref();

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function validTime(value) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(
    value || ''
  );
}

function phone(value) {
  const raw = String(value || '').replace(/[^\d+]/g, '');

  return raw.startsWith('+66')
    ? `0${raw.slice(3)}`
    : raw;
}

async function db(query) {
  const { data, error } = await query;

  if (error) throw error;

  return data;
}

const OWNER_ACTIONS = new Set([
  'booking_create', 'booking_update', 'booking_delete', 'close', 'open',
  'hours_list', 'hours_preview', 'hours_add', 'hours_delete', 'special_booking_create', 'direct_special_create'
]);

const DEPOSITS = STAFF_OPTIONS && process.env.SINDY_DEPOSITS === 'true';
// Controlled rollout: V8 only when all existing prerequisites and the migration are ready.
const HISTORY_V8 = MANAGED_SESSIONS && BOOKING_AUDIT && DEPOSITS && process.env.OWNER_DEVICE_HISTORY_V8 === 'true';
// Ready mode shows the owner UI without touching Meta or requiring the V9 migration.
const META_LIVE = HISTORY_V8 && META_INBOX.enabled && META_INBOX.configured;
const META_READY = HISTORY_V8 && (META_LIVE || process.env.OWNER_META_INBOX_READY === 'true');
function browserIdentity(req,res) {
  const values=String(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith('adore_device='));
  let token=values.length===1?values[0].slice('adore_device='.length):'';
  if(!/^[0-9a-f]{64}$/.test(token)) {
    // Stable for concurrent first requests of an existing authenticated session.
    token=sign('adore-device-init:v8:'+req.managedSession.key);
    res.append('Set-Cookie',['adore_device='+token,'Path=/','HttpOnly','SameSite=Strict','Max-Age=31536000',APP_URL.protocol==='https:'?'Secure':''].filter(Boolean).join('; '));
  }
  return {p_key:req.managedSession.key,p_browser:sign('adore-browser:v8:'+token),p_platform:deviceLabel(req.headers['user-agent']).replace(/^iOS\/iPadOS/,/iPhone/i.test(req.headers['user-agent']||'')?'iPhone / iOS':/iPad/i.test(req.headers['user-agent']||'')?'iPad / iPadOS':'iOS/iPadOS')};
}
async function deviceAction(req,res,action,extra={}) {
  const result=await db(supabase.rpc('adore_device_v8',{...browserIdentity(req,res),p_action:action,...extra}));
  if(result?.status===401)throw problem('กรุณาเข้าสู่ระบบอีกครั้ง',401);
  if(result?.status===404)throw problem('อุปกรณ์นี้ยังไม่ลงทะเบียน กรุณาเปิดเว็บจากเครื่องนั้นก่อน',404);
  if(result?.status!==200)throw problem('ระบบอุปกรณ์ไม่พร้อมใช้งาน',503);
  return result;
}
async function bookingCommand(req,res,action,payload) {
  if(!HISTORY_V8)return command(action,payload);
  return db(supabase.rpc('adore_owner_command_v8',{p_action:action,p:payload,...browserIdentity(req,res)}));
}
async function command(action, payload) {
  if (!OWNER_ACTIONS.has(action)) throw problem('คำสั่งไม่ถูกต้อง', 400);
  if (DEPOSITS) return db(supabase.rpc('adore_owner_command_v7',{p_action:action,p:payload}));
  if (STAFF_OPTIONS) return db(supabase.rpc('adore_owner_command_v5', {p_action:action,p:payload}));
  if (STAFF_POLICY) return db(supabase.rpc('adore_owner_command_v4', { p_action: action, p: payload }));
  if (SCHEMA_V3) return db(supabase.rpc('adore_owner_command_v3', { p_action: action, p: payload }));
  return db(supabase.rpc('adore_owner_command', {
    p_action: action,
    p: payload
  }));
}

async function closedDates(table) {
  const rows = await db(
    supabase.from(table).select('date')
  );

  return (rows || []).map(x => x.date);
}

async function bookingDates() {
  const dates = [];

  for (let offset = 0; ; offset += 1000) {
    const rows = await db(
      supabase.from('bookings')
        .select('date')
        .order('id')
        .range(offset, offset + 999)
    );

    dates.push(...(rows || []).map(x => x.date));

    if (!rows || rows.length < 1000) break;
  }

  return dates;
}

function bookingPayload(body) {
  const payload = {
    date: String(body.date || ''),
    time: String(body.time || ''),
    stylist: String(body.stylist || ''),
    name: String(body.name || '').trim(),
    phone: phone(body.phone),
    gender: String(body.gender || ''),
    service: String(body.service || '').trim(),
    note: String(body.note || '').trim() || null,
    // Never forward a client-supplied overlap token. V4/V5 RPC atomically rejects conflicts.
    duration_minutes: Number(body.duration_minutes ?? 60)
  };

  if (STAFF_OPTIONS && payload.stylist==='Bank' && ['male','female'].includes(payload.gender)) payload.service=payload.gender==='male'?'ตัดผมชาย':'ตัดผมหญิง';

  if (
    !validDate(payload.date) ||
    !validTime(payload.time) ||
    !['Bank', 'Sindy', 'Assist'].includes(payload.stylist) ||
    !['male', 'female'].includes(payload.gender) ||
    !payload.name ||
    payload.name.length > 100 ||
    payload.phone.length > 20 ||
    payload.service.length > 200 ||
    (STAFF_POLICY && !payload.service) ||
    (payload.note || '').length > 2000 ||
    !Number.isInteger(payload.duration_minutes) ||
    payload.duration_minutes < 30 ||
    payload.duration_minutes > 600 ||
    payload.duration_minutes % 30 !== 0
  ) {
    throw problem('กรุณาตรวจสอบข้อมูลการจอง');
  }

  if (body.deposit !== undefined) {
    if (!DEPOSITS) throw problem('ระบบมัดจำยังไม่เปิดใช้งาน', 400);
    payload.deposit=normalizeDeposit(body.deposit,payload.stylist);
  }
  return payload;
}


function minuteOf(time) {
  const [hour, minute] = String(time).slice(0, 5).split(':').map(Number);
  return hour * 60 + minute;
}

function overlapsRange(start, duration, otherStart, otherDuration) {
  const end = start + duration;
  const otherEnd = otherStart + otherDuration;
  return start < otherEnd && end > otherStart;
}

function bookingConflict(rows, payload) {
  const start = minuteOf(payload.time);

  return (rows || []).find(row =>
    row.date === payload.date &&
    row.stylist === payload.stylist &&
    overlapsRange(
      start,
      payload.duration_minutes,
      minuteOf(row.time),
      Number(row.duration_minutes || 60)
    )
  );
}

// เข้าสู่ระบบ: PIN mode is opt-in; removing OWNER_PIN restores password mode.
const passwordLoginLimit = limit('login', 20, 15 * 60000);
app.post(
  '/owner/login',
  (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    return PIN_MODE ? next() : passwordLoginLimit(req, res, next);
  },
  route(async (req, res) => {
    const credential = req.body?.password;
    if (PIN_MODE) {
      const deviceVerified = !DEVICE_VERIFY || (typeof req.body?.device_password === 'string' && same(req.body.device_password, OWNER_PASSWORD));
      const result = await checkPin(credential, req.ip, deviceVerified);
      if (!result.ok) {
        if (result.status === 429) {
          res.setHeader('Retry-After', String(result.retryAfter));
          throw problem('กรอก PIN ผิดหลายครั้ง กรุณาลองใหม่ภายหลัง', 429);
        }
        if (result.status === 503) {
          throw problem('ระบบตรวจสอบ PIN ไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง', 503);
        }
        throw problem(DEVICE_VERIFY ? 'PIN หรือรหัสยืนยันอุปกรณ์ไม่ถูกต้อง' : 'PIN ไม่ถูกต้อง', 401);
      }
    } else if (typeof credential !== 'string' || !same(credential, OWNER_PASSWORD)) {
      throw problem('รหัสผ่านไม่ถูกต้อง', 401);
    }

    if (MANAGED_SESSIONS) {
      const token = await managed.create(deviceLabel(req.headers['user-agent']));
      res.setHeader('Set-Cookie', cookie(token, MANAGED_SECONDS));
      return res.json({ success: true });
    }

    const value =
      `${Date.now() + SESSION_SECONDS * 1000}.` +
      randomBytes(16).toString('hex');

    res.setHeader(
      'Set-Cookie',
      cookie(`${value}.${sign(value)}`, SESSION_SECONDS)
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true });
  })
);

app.get('/owner/session', owner, route(async (req,res)=>{
  res.json({success:true,line_ready:false});
}));

app.post('/owner/logout', route(async (req, res) => {
  if (MANAGED_SESSIONS) {
    // If the store is down, report failure; never claim server-side revocation.
    try { await managed.logout(req.headers.cookie); }
    catch { throw problem('ออกจากระบบไม่สำเร็จ กรุณาลองใหม่', 503); }
  }
  res.setHeader('Set-Cookie', cookie('', 0));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ success: true });
}));

// Audit records are metadata only. Cursor is an opaque decimal string, not a JS number.
// Opt-in pilot. OAuth callback only records a short-lived authorization code;
 // exchanging it requires the same authenticated owner session, not a cross-site cookie.
if(META_READY){
 app.get('/owner/meta-inbox/status',owner,route(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(!META_LIVE)return res.json({configured:false,connected:false,ready:true,count:null});
  res.json(await metaInbox.status());
 }));
}
if(META_LIVE){
 const sessionKey=req=>req.managedSession?.key;
 app.post('/owner/meta-inbox/start',owner,limit('meta-start',5,60000),route(async(req,res)=>{if((await metaInbox.status()).connected)throw problem('ร้านเชื่อมต่อ Meta แล้ว',409);res.json(metaInbox.start(sessionKey(req)));}));
 app.get('/owner/meta-inbox/callback',limit('meta-callback',30,60000),(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
  const ok=metaInbox.callback(req.query);
  res.status(ok?200:400).type('html').send(ok?'<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Adore Hair</title><h2>ได้รับการอนุญาตแล้ว</h2><p>กลับไปที่ Adore Hair ระบบจะตรวจสอบการเชื่อมต่ออัตโนมัติ หรือกดตรวจสอบการเชื่อมต่อหากจำเป็น</p></html>':'<!doctype html><html lang="th"><meta charset="utf-8"><title>Adore Hair</title><h2>ไม่ได้รับการอนุญาต หรือคำขอหมดอายุ</h2><p>กลับไปที่ Adore Hair เพื่อเริ่มเชื่อมต่ออีกครั้ง</p></html>');
 });
 app.post('/owner/meta-inbox/finish',owner,limit('meta-finish',12,60000),route(async(req,res)=>res.json(await metaInbox.finish(sessionKey(req)))));
 app.post('/owner/meta-inbox/disconnect',owner,limit('meta-disconnect',5,15*60000),route(async(req,res)=>{if(!same(req.body.owner_password||'',OWNER_PASSWORD))throw problem('ต้องใช้รหัสผ่านเจ้าของร้านเพื่อยกเลิกการเชื่อมต่อ',403);res.json(await metaInbox.disconnect());}));
 app.post('/owner/meta-inbox/sync',owner,limit('meta-sync',4,60000),route(async(req,res)=>{await metaInbox.scan();res.json(await metaInbox.status());}));
 app.get('/owner/meta-inbox/candidates',owner,limit('meta-read',12,60000),route(async(req,res)=>{
  const result=await metaInbox.candidates();
  const dates=[...new Set(result.candidates.map(c=>c.suggested.date).filter(validDate))];
  const rows=dates.length?await db(supabase.from('bookings').select('id,date,time,stylist,name,phone').in('date',dates)): [];
  for(const candidate of result.candidates){
   const x=candidate.suggested;
   candidate.possible_existing=(rows||[]).filter(b=>b.date===x.date&&(
    (x.phone&&phone(b.phone)===x.phone)||(x.name&&String(b.name||'').trim()===x.name)||
    (x.stylist&&x.time&&b.stylist===x.stylist&&String(b.time).slice(0,5)===x.time)
   )).slice(0,5).map(b=>({id:String(b.id),date:b.date,time:b.time,stylist:b.stylist}));
  }
  res.json(result);
 }));
 const candidateKey=body=>{
  const channel=String(body.channel||''),conversation_id=String(body.conversation_id||''),revision=String(body.revision||'');
  if(!['messenger','instagram'].includes(channel)||!/^[a-zA-Z0-9_:\-.]{1,200}$/.test(conversation_id)||!(/^[0-9a-f]{64}$/.test(revision)))throw problem('รายการแจ้งเตือนไม่ถูกต้อง');
  return {channel,conversation_id,revision};
 };
 app.post('/owner/meta-inbox/dismiss',owner,route(async(req,res)=>{
  const result=await metaStore('dismiss',candidateKey(req.body));if(result.status!==200)throw problem('รายการนี้ถูกจัดการแล้ว กรุณาโหลดใหม่',409);res.json({success:true});
 }));
 app.post('/owner/meta-inbox/import',owner,route(async(req,res)=>{
  const key=candidateKey(req.body);const payload=bookingPayload(req.body.booking||{});
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(payload.date<today)throw problem('ไม่สามารถนำคิวในอดีตมาจองใหม่');
  const result=await db(supabase.rpc('adore_meta_import_v9',{p_channel:key.channel,p_conversation:key.conversation_id,p_revision:key.revision,p:payload,...browserIdentity(req,res)}));
  res.status(201).json(result);
 }));
 // Store-level lease coalesces scans across all authenticated devices; no background process when host sleeps.
 if(META_INBOX.configured)setInterval(()=>{void metaInbox.scan().catch(()=>{});},60000).unref();
}

app.get('/owner/audit', owner, route(async (req, res) => {
  if (!BOOKING_AUDIT) throw problem('ระบบประวัติคิวยังไม่เปิดใช้งาน', 404);
  const before = req.query.before;
  if (before !== undefined && (typeof before !== 'string' || !/^[1-9][0-9]{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n))
    throw problem('ตัวระบุหน้าประวัติไม่ถูกต้อง');
  const result = HISTORY_V8
    ? await db(supabase.rpc('adore_booking_history_v8',{p_before_id:before ?? null}))
    : await db(supabase.rpc('adore_booking_audit_list_v1', {p_before_id:before ?? null,p_limit:50}));
  if (!result || !Array.isArray(result.events) || result.events.length > 50 ||
      (result.next_cursor !== null && (typeof result.next_cursor !== 'string' || !/^[1-9][0-9]{0,18}$/.test(result.next_cursor))))
    throw problem('ระบบประวัติคิวไม่พร้อมใช้งาน',503);
  // Historical records without snapshots: only look up the same immutable booking ID.
  // Current booking values are separate from the event snapshot; never reconstruct past values.
  const legacyIds=HISTORY_V8?[...new Set(result.events.filter(e=>!e.before_data&&!e.after_data&&!e.device_id&&e.action!=='DELETE').map(e=>String(e.booking_id)).filter(id=>/^[1-9][0-9]{0,18}$/.test(id)&&BigInt(id)<=9223372036854775807n))]:[];
  const currentBookings=new Map();
  if(legacyIds.length){
    const rows=await db(supabase.from('bookings').select('id,name,service').in('id',legacyIds));
    for(const row of rows||[])currentBookings.set(String(row.id),{name:row.name,service:row.service});
  }
  // Explicit projection: never send extra fields returned by an altered backend.
  const events = result.events.map(e => ({
    id:String(e.id),booking_id:String(e.booking_id),event_at:e.event_at,action:e.action,
    booking_date:e.booking_date,booking_time:e.booking_time,stylist:e.stylist,
    changed_fields:Array.isArray(e.changed_fields) ? e.changed_fields : [],
    ...(HISTORY_V8?{customer_name:e.customer_name,service:e.service,device_id:e.device_id,device_name:e.device_name,owner_name:e.owner_name,model:e.model,platform:e.platform,before_data:e.before_data,after_data:e.after_data,current_booking:!e.before_data&&!e.after_data&&!e.device_id&&e.action!=='DELETE'?(currentBookings.get(String(e.booking_id))||null):null}:{})
  }));
  res.json({events,next_cursor:result.next_cursor});
}));

app.get('/owner/devices', owner, route(async (req, res) => {
  if (!MANAGED_SESSIONS) throw problem('ระบบจัดการอุปกรณ์ยังไม่เปิดใช้งาน', 404);
  if(HISTORY_V8){const result=await deviceAction(req,res,'list');return res.json({devices:result.devices});}
  res.json(await managed.list(req.managedSession.key));
}));

// Registration is independent of authentication; existing valid sessions remain valid.
app.get('/owner/device-registration',owner,route(async(req,res)=>{
  if(!HISTORY_V8)throw problem('ยังไม่รองรับการลงทะเบียนอุปกรณ์',404);
  const result=await deviceAction(req,res,'bind');
  const {device_id,device_name,owner_name,model,platform,registration_required}=result;
  res.json({device_id,device_name,owner_name,model,platform,registration_required});
}));
app.post('/owner/device-registration',owner,route(async(req,res)=>{
  if(!HISTORY_V8)throw problem('ยังไม่รองรับการลงทะเบียนอุปกรณ์',404);
  const {device_name,owner_name='',model=''}=req.body||{};
  if([device_name,owner_name,model].some(v=>typeof v!=='string'||v.length>100)||!device_name.trim())throw problem('กรุณาระบุชื่ออุปกรณ์ (ไม่เกิน 100 ตัวอักษร)');
  const result=await deviceAction(req,res,'register',{p_name:device_name.trim(),p_owner:owner_name.trim(),p_model:model.trim()});
  if(result.registration_required!==false||!result.device_name)throw problem('ยังไม่สามารถยืนยันการบันทึกชื่ออุปกรณ์ได้',503);
  res.json({success:true,device_name:result.device_name,registration_required:false});
}));
app.post('/owner/devices/rename',owner,route(async(req,res)=>{
  if(!HISTORY_V8)throw problem('ยังไม่รองรับการตั้งชื่ออุปกรณ์',404);
  const {id,device_name,owner_name,model}=req.body||{};
  if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw problem('อุปกรณ์ไม่ถูกต้อง');
  if([device_name,owner_name,model].some(v=>typeof v!=='string'||v.length>100)||!device_name.trim())throw problem('ชื่อหรือรุ่นอุปกรณ์ไม่ถูกต้อง');
  await deviceAction(req,res,'rename',{p_id:id,p_name:device_name.trim(),p_owner:owner_name.trim(),p_model:model.trim()});
  res.json({success:true});
}));
// Exact phone match only. POST avoids phone numbers in access-log URLs.
app.post('/owner/customer-history',owner,limit('customer-history',60,60000),route(async(req,res)=>{
  if(!HISTORY_V8)throw problem('ยังไม่รองรับประวัติลูกค้า',404);
  const value=req.body?.phone;
  if(typeof value!=='string'||value.length>40)throw problem('เบอร์โทรไม่ถูกต้อง');
  const result=await db(supabase.rpc('adore_customer_history_v8',{p_phone:value}));
  if(!result||!Array.isArray(result.bookings)||!Array.isArray(result.services))throw problem('ระบบประวัติลูกค้าไม่พร้อมใช้งาน',503);
  res.json(result);
}));
app.post('/owner/devices/revoke', owner, route(async (req, res) => {
  if (!MANAGED_SESSIONS) throw problem('ระบบจัดการอุปกรณ์ยังไม่เปิดใช้งาน', 404);
  const id = req.body?.id;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw problem('อุปกรณ์ไม่ถูกต้อง');
  await managed.revoke(req.managedSession.key, id);
  res.json({success:true});
}));

app.post('/owner/devices/revoke-all', owner, route(async (req, res) => {
  if (!MANAGED_SESSIONS) throw problem('ระบบจัดการอุปกรณ์ยังไม่เปิดใช้งาน', 404);
  await managed.revokeAll(req.managedSession.key);
  res.setHeader('Set-Cookie', cookie('', 0));
  res.json({success:true});
}));

// ส่งหน้าเว็บเดิม พร้อมส่วนเสริม
async function sendOwnerPage(res) {
  let html = await readFile(
    path.join(PUBLIC_DIR, 'index.html'),
    'utf8'
  );

  // Publish the login mode, never the PIN or password.
  html = html.replace('<html lang="th">', '<html lang="th" data-login-mode="' + (PIN_MODE ? 'pin' : 'password') + '" data-managed-sessions="' + (MANAGED_SESSIONS ? 'true' : 'false') + '" data-device-verify="' + (DEVICE_VERIFY ? 'true' : 'false') + '" data-owner-schema-v3="' + (SCHEMA_V3 ? 'true' : 'false') + '" data-staff-policy="' + (STAFF_POLICY ? 'true' : 'false') + '" data-staff-options="' + (STAFF_OPTIONS ? 'true' : 'false') + '" data-sindy-deposits="' + (DEPOSITS ? 'true' : 'false') + '" data-device-history-v8="' + (HISTORY_V8 ? 'true' : 'false') + '">');

  html = html.replace(
    /<\/head\s*>/i,
    '<link rel="stylesheet" href="/special-hours.css"><link rel="stylesheet" href="/booking-timeline.css">' + (STAFF_OPTIONS ? '<link rel="stylesheet" href="/free-slots.css">' : '') + (DEPOSITS ? '<link rel="stylesheet" href="/sindy-deposit.css">' : '') + (MANAGED_SESSIONS ? '<link rel="stylesheet" href="/owner-devices.css">' : '') + (BOOKING_AUDIT ? '<link rel="stylesheet" href="/owner-audit.css">' : '') + '<link rel="stylesheet" href="/owner-popup-close.css">' + (META_READY?'<link rel="stylesheet" href="/meta-inbox-v9.css">':'') + '</head>'
  );

  html = html.replace(
    /<\/body\s*>/i,
    '<script src="/online-owner.js"></script><script src="/special-hours.js"></script><script src="/booking-timeline.js"></script>' + (DEPOSITS ? '<script src="/sindy-deposit.js"></script>' : '') + (BOOKING_AUDIT ? '<script src="/owner-audit.js"></script>' : '') + (STAFF_OPTIONS ? '<script src="/free-slots.js"></script>' : '') + (HISTORY_V8 ? '<script src="/customer-history-v8.js"></script>' : '') + '<script src="/owner-popup-close.js"></script>' + (META_READY?'<script src="/meta-inbox-v9.js"></script>':'') + '</body>'
  );

  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(html);
}

app.get(
  ['/', '/index.html'],
  route(async (req, res) => {
    await sendOwnerPage(res);
  })
);

// Public policy documents: no owner session or customer data needed.
for (const [url, file] of [['/privacy','privacy.html'],['/terms','terms.html'],['/data-deletion','data-deletion.html']]) {
  // Do not publish unapproved drafts, including their direct static filenames.
  app.get([url,'/'+file], (_req,res)=>process.env.OWNER_POLICY_PUBLISHED==='true'?res.sendFile(path.resolve(PUBLIC_DIR,'../docs/policy-drafts',file)):res.status(404).send('เอกสารยังไม่เผยแพร่'));
}

// Retired customer booking and LINE endpoints remain explicitly unavailable.
app.use(['/queue', '/queue.html', '/book.html', '/api/public', '/line/webhook', '/public-calendar', '/public-closed-days'], (req, res) => {
  res.status(410).send('ร้านใช้ระบบจัดการคิวภายในเท่านั้น');
});

// วันปิดร้าน
for (const [base, table, closeAction, openAction] of [
  ['/closed-days', 'closed_days', 'close', 'open']
]) {
  app.get(base, owner, route(async (req, res) => {
    res.json(await closedDates(table));
  }));

  app.post(base, owner, route(async (req, res) => {
    if (!validDate(req.body.date)) {
      throw problem('วันที่ไม่ถูกต้อง');
    }

    res.json(await command(closeAction, {
      date: req.body.date
    }));
  }));

  app.delete(
    `${base}/:date`,
    owner,
    route(async (req, res) => {
      if (!validDate(req.params.date)) {
        throw problem('วันที่ไม่ถูกต้อง');
      }

      res.json(await command(openAction, {
        date: req.params.date
      }));
    })
  );
}

// คิวเจ้าของร้าน
app.get('/bookings', owner, route(async (req, res) => {
  let query = supabase.from('bookings')
    .select('*')
    .order('time', { ascending: true });

  if (req.query.date) {
    if (!validDate(req.query.date)) {
      throw problem('วันที่ไม่ถูกต้อง');
    }

    query = query.eq('date', req.query.date);
  }

  res.json(await db(query) || []);
}));

// Owner-only availability: bundle the selected day's bookings and historical
// reservations in one HTTP response. The old read-only API remains compatible.
app.get('/owner/staff-settings', owner, route(async (req,res)=>{
  if(!STAFF_OPTIONS) throw problem('ไม่รองรับการตั้งค่านี้',404);
  res.json(await db(supabase.rpc('adore_owner_command_v5',{p_action:'staff_settings_get',p:{}})));
}));
app.post('/owner/staff-settings', owner, route(async (req,res)=>{
  if(!STAFF_OPTIONS) throw problem('ไม่รองรับการตั้งค่านี้',404);
  if(typeof req.body.assist_active!=='boolean') throw problem('การตั้งค่าไม่ถูกต้อง');
  res.json(await db(supabase.rpc('adore_owner_command_v5',{p_action:'staff_settings_set',p:{assist_active:req.body.assist_active}})));
}));

// Owner-only availability search: bounded read-only queries, no customer details.
app.get('/owner/free-slots', owner, route(async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!STAFF_OPTIONS)throw problem('ยังไม่รองรับการค้นหาคิวว่าง',404);
  const settings=await db(supabase.rpc('adore_owner_command_v5',{p_action:'staff_settings_get',p:{}}));
  if(typeof settings?.assist_active!=='boolean')throw problem('ไม่สามารถตรวจสอบสถานะช่าง',503);
  let search;
  try{search=normalizeSearch(req.query,new Date(),settings.assist_active);}catch(e){throw problem(e.message,400);}
  const from=addDays(search.start,-1),to=addDays(search.end,1);
  async function readAll(table,columns,begin,end,staff,order){
    const rows=[];
    for(let offset=0;offset<10000;offset+=200){
      let q=supabase.from(table).select(columns).gte('date',begin).lte('date',end);
      if(staff)q=q.eq('stylist',staff);
      for(const key of order)q=q.order(key,{ascending:true});
      const page=await db(q.range(offset,offset+199));
      if(!Array.isArray(page))throw Error('Invalid schedule response');
      rows.push(...page);
      if(page.length<200)return rows;
    }
    throw problem('ข้อมูลคิวมีจำนวนมาก กรุณาลดช่วงค้นหา',503);
  }
  const [bookings,closedDays,rules]=await Promise.all([
    readAll('bookings','date,time,stylist,gender,duration_minutes',from,to,search.staff,['date','time','id']),
    readAll('closed_days','date',search.start,search.end,null,['date']),
    readAll('adore_special_hours','date,stylist,kind,start_min,end_min',from,to,search.staff,['date','id'])
  ]);
  res.json(findSlots(search,{bookings,closedDays,rules}));
}));

app.get('/owner/availability', owner, route(async (req, res) => {
  const date = req.query.date;
  if (!validDate(date)) throw problem('วันที่ไม่ถูกต้อง');

  if (SCHEMA_V3) {
    const bookings = await db(supabase.from('bookings').select('*').eq('date', date).order('time', {ascending:true}));
    const settings=STAFF_OPTIONS ? await db(supabase.rpc('adore_owner_command_v5',{p_action:'staff_settings_get',p:{}})) : null;
    const deposits=DEPOSITS ? await db(supabase.rpc('adore_owner_command_v7',{p_action:'deposit_list',p:{date}})) : [];
    const byId=new Map((deposits||[]).map(d=>[String(d.booking_id),d]));
    const rows=(bookings||[]).map(b=>byId.has(String(b.id))?{...b,deposit:byId.get(String(b.id))}:b);
    return res.json({bookings:rows,pending:[],...(settings?{staff_settings:settings}:{})});
  }
  const [bookings, pending] = await Promise.all([
    db(supabase.from('bookings')
      .select('*')
      .eq('date', date)
      .order('time', { ascending: true })),
    db(supabase.from('online_requests')
      .select('id,date,time,stylist,duration_minutes')
      .eq('status', 'pending')
      .eq('date', date))
  ]);

  res.json({ bookings: bookings || [], pending: pending || [] });
}));

app.get('/calendar-days', owner, route(async (req, res) => {
  if (SCHEMA_V3) return res.json(await db(supabase.rpc('adore_calendar_counts_v3')) || {});
  const result = {};

  for (const date of await bookingDates()) {
    result[date] = (result[date] || 0) + 1;
  }

  res.json(result);
}));

app.get('/owner/deposits/:id/slip', owner, route(async (req,res)=>{
  if(!DEPOSITS || !/^\d{1,19}$/.test(req.params.id)) throw problem('ไม่พบสลิป',404);
  const data=await db(supabase.rpc('adore_owner_command_v7',{p_action:'deposit_slip',p:{id:req.params.id}}));
  if(!data?.jpeg)throw problem('ไม่พบสลิป',404);
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.type('image/jpeg').send(Buffer.from(data.jpeg,'base64'));
}));

app.post('/bookings', owner, route(async (req, res) => {
  res.json(await bookingCommand(req,res,
    'booking_create',
    bookingPayload(req.body)
  ));
}));

app.put('/bookings/:id', owner, route(async (req, res) => {
  const current = await db(
    supabase.from('bookings')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle()
  );

  if (!current) {
    throw problem('ไม่พบรายการจอง', 404);
  }

  const payload = bookingPayload({
    ...current,
    ...req.body,
    stylist: current.stylist
  });

  res.json(await bookingCommand(req,res,'booking_update', {
    ...payload,
    id: req.params.id
  }));
}));

app.delete(
  '/bookings/:id',
  owner,
  route(async (req, res) => {
    res.json(await bookingCommand(req,res,'booking_delete', {
      id: req.params.id
    }));
  })
);

// คำขอของเจ้าของร้าน
app.get('/owner/requests', owner, route(async (req, res) => {
  if (SCHEMA_V3) return res.json([]);
  const rows = await db(
    supabase.from('online_requests')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
  );

  res.json(rows || []);
}));

// Special hours: all mutations share the database transaction lock.
app.get('/owner/special-hours', owner, route(async (req, res) => {
  if (!validDate(req.query.date)) throw problem('วันที่ไม่ถูกต้อง');
  res.json(await command('hours_list', { date: req.query.date }));
}));
app.post('/owner/special-hours/:action', owner, route(async (req, res) => {
  if (!['preview', 'add', 'delete'].includes(req.params.action)) throw problem('คำสั่งไม่ถูกต้อง');
  res.json(await command('hours_' + req.params.action, req.body));
}));
app.post('/owner/special-bookings', owner, route(async (req, res) => {
  res.json(await bookingCommand(req,res,'special_booking_create', bookingPayload(req.body)));
}));


// เพิ่มคิวพิเศษโดยตรง โดยไม่ต้องเปิดช่วงรับคิวล่วงหน้า
app.post('/owner/special-bookings/direct', owner, route(async (req, res) => {
  const payload = bookingPayload(req.body);

  if (DEPOSITS) return res.status(201).json(await bookingCommand(req,res,'direct_special_create',payload));
  if (STAFF_OPTIONS) return res.status(201).json(await db(supabase.rpc('adore_owner_command_v5',{p_action:'direct_special_create',p:payload})));
  if (STAFF_POLICY) return res.status(201).json(await db(supabase.rpc('adore_owner_command_v4',{p_action:'direct_special_create',p:payload})));

  // Opt in only after the additive RPC has been installed and verified.
  // Never retry a potentially committed write through the legacy path.
  if (SCHEMA_V3) {
    const result = await db(supabase.rpc('adore_direct_special_v3', {p:payload}));
    if (result?.status === 201 && result.booking?.id != null) return res.status(201).json(result.booking);
    if ([400,403,409].includes(result?.status) && typeof result.error === 'string') {
      const {status,error,code,block}=result;
      return res.status(status).json({error,...(code?{code}:{}),...(block?{block}:{})});
    }
    throw problem('ระบบบันทึกคิวพิเศษไม่พร้อมใช้งาน กรุณาตรวจสอบคิวก่อนลองใหม่',503);
  }
  if (ATOMIC_SPECIAL) {
    const result = await db(supabase.rpc('adore_direct_special_v1', { p: payload }));
    if (result?.status === 201 && result.booking?.id != null) {
      return res.status(201).json(result.booking);
    }
    if ([400, 403, 409].includes(result?.status) && typeof result.error === 'string') {
      const { status, error, code, block } = result;
      return res.status(status).json({ error, ...(code ? { code } : {}), ...(block ? { block } : {}) });
    }
    throw problem('ระบบบันทึกคิวพิเศษไม่พร้อมใช้งาน กรุณาตรวจสอบคิวก่อนลองใหม่', 503);
  }

  const start = minuteOf(payload.time);
  const end = start + payload.duration_minutes;

  if (end > 1440) {
    throw problem('เวลานัดต้องจบภายในวันเดียวกัน');
  }

  const hours = await command('hours_list', {
    date: payload.date
  });

  if (hours?.shop_closed) {
    throw problem(
      'ร้านปิดทั้งวัน ต้องเปิดร้านก่อนจึงจะเพิ่มคิวใหม่ได้',
      403
    );
  }

  const blockingRule = (hours?.rules || []).find(rule =>
    rule.kind === 'closed' &&
    rule.stylist === payload.stylist &&
    start >= Number(rule.start_min) && start < Number(rule.end_min)
  );

  if (blockingRule) {
    return res.status(409).json({
      error: 'ช่วงเวลานี้ถูกปิดคิวไว้',
      code: 'STYLIST_BLOCKED',
      block: {
        id: blockingRule.id,
        start_min: blockingRule.start_min,
        end_min: blockingRule.end_min,
        note: blockingRule.note || null
      }
    });
  }

  const [booked, pending] = await Promise.all([
    db(
      supabase.from('bookings')
        .select('id,date,time,stylist,duration_minutes')
        .eq('date', payload.date)
        .eq('stylist', payload.stylist)
    ),
    db(
      supabase.from('online_requests')
        .select('id,date,time,stylist,duration_minutes')
        .eq('status', 'pending')
        .eq('date', payload.date)
        .eq('stylist', payload.stylist)
    )
  ]);

  const existingConflict = bookingConflict(booked, payload);
  const pendingConflict = bookingConflict(pending, payload);

  if (existingConflict || pendingConflict) {
    return res.status(409).json({
      error: 'ช่วงเวลานี้มีคิวอยู่แล้ว กรุณาเลือกเวลาอื่น',
      code: 'BOOKING_CONFLICT'
    });
  }

  const created = await db(
    supabase.from('bookings')
      .insert({ ...payload, is_special: true })
      .select('*')
      .single()
  );

  res.status(201).json(created);
}));

app.use(express.static(PUBLIC_DIR, {
  index: false,
  dotfiles: 'deny',
  maxAge: 0
}));

app.use((error, req, res, next) => {
  let status = error.status || 500;
  let message = error.message || 'เกิดข้อผิดพลาด';

  if (STAFF_POLICY && error.code === 'P0409') {
    return res.status(409).json({error:'ช่วงเวลานี้ Sindy มีคิวแล้ว กรุณาเลือกเวลาอื่น',code:'BOOKING_CONFLICT'});
  }
  if (error.code === 'P0001') {
    status = message === 'Shop closed' ? 403 : 409;
  } else if (
    ['23505', '23P01', '40001', '40P01'].includes(error.code)
  ) {
    status = 409;
    message =
      'มีการเปลี่ยนแปลงคิวพร้อมกัน กรุณาลองใหม่';
  } else if (error.code?.startsWith('22')) {
    status = 400;
    message = 'รูปแบบข้อมูลไม่ถูกต้อง';
  }

  if (status >= 500) {
    console.error(
      '[Server]',
      error.code || error.message
    );

    message =
      'ระบบขัดข้องชั่วคราว กรุณาลองใหม่หรือติดต่อร้าน';
  }

  res.status(status).json({ error: message });
});

app.listen(PORT, () => {
  console.log(
    `Adore Hair server running on port ${PORT}`
  );

});
