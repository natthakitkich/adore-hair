import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const server = read('server.js');
const app = read('public/app.js');
const owner = read('public/online-owner.js');
const html = read('public/index.html');

test('retired customer and audio assets are absent', () => {
  for (const path of ["public/alert-audio.js","public/book.html","public/book.js","public/queue.html","public/queue.js","public/queue.css","public/online.css"]) {
    assert.equal(existsSync(new URL('../' + path, import.meta.url)), false, path);
  }
  assert.doesNotMatch(app, /OWNER_PIN|showSoundBannerIfNeeded|enableSoundBtn|soundBanner|adore_logged_in/);
  assert.doesNotMatch(html, /alert-audio\.js|book\.js|queue\.js|queue\.css/);
});

test('owner script and stylesheet order is preserved', () => {
  assert.ok(html.indexOf('style.css') < html.indexOf('liquid-glass.css'));
  assert.ok(html.indexOf('app.js') < html.indexOf('booking-extras.js'));
  assert.ok(server.includes('<link rel="stylesheet" href="/special-hours.css">'));
  assert.ok(server.includes('<script src="/online-owner.js"></script><script src="/special-hours.js"></script>'));
});

test('retired public routes still return HTTP 410', () => {
  assert.match(server, /app\.use\(\[.*'\/line\/webhook'.*\][\s\S]*?res\.status\(410\)/);
});

test('server-side authentication and booking compatibility remain present', () => {
  for (const route of ['/owner/login', '/owner/session', '/owner/logout', '/bookings', '/closed-days', '/owner/requests', '/owner/special-hours', '/owner/special-bookings/direct']) {
    assert.ok(server.includes(route), route);
  }
  assert.ok(server.includes('OWNER_PASSWORD.length < 12'));
  assert.ok(server.includes("supabase.rpc('adore_owner_command'"));
  assert.ok(server.includes("'HttpOnly'"));
  assert.ok(owner.includes("call('/owner/login'"));
  assert.ok(owner.includes("call('/owner/session'"));
  assert.match(owner, /\/owner\/availability\?date=/);
});

test('retired duplicate owner implementations are absent', () => {
  for (const name of ['loadBookings', 'renderTimeOptions', 'renderTable', 'generateEditTimeOptions']) {
    assert.doesNotMatch(app, new RegExp('function\\s+' + name + '\\s*\\('));
    assert.match(owner, new RegExp('\\b' + name + '\\s*=\\s*(?:async\\s+)?function'));
  }
  assert.doesNotMatch(app, /\.getElementById\('(?:saveEdit|deleteEdit)'\)\s*\.onclick/);
});

test('owner requests use an explicit helper instead of replacing native fetch', () => {
  assert.match(owner, /\bownerFetch\s*=\s*async/);
  assert.doesNotMatch(owner, /window\.fetch\s*=/);
  assert.doesNotMatch(app, /\bfetch\(/);
  assert.doesNotMatch(read('public/special-hours.js'), /\bfetch\(/);
  assert.match(app, /\bownerFetch\(/);
  assert.match(read('public/special-hours.js'), /\bownerFetch\(/);
});

test('historical booking compatibility and retired route protections remain', () => {
  assert.match(server, /supabase\.from\('online_requests'\)/);
  assert.match(server, /pendingConflict/);
  assert.match(owner, /\/owner\/availability\?date=/);
  assert.doesNotMatch(server, /href="\/online\.css"/);
});

test('availability combines date-scoped bookings and minimal historical pending slots', () => {
  const endpoint = server.slice(server.indexOf("app.get('/owner/availability'"), server.indexOf("app.get('/calendar-days'"));
  assert.match(endpoint, /owner, route/);
  assert.match(endpoint, /validDate\(date\)/);
  assert.match(endpoint, /from\('bookings'\)/);
  assert.match(endpoint, /from\('online_requests'\)/);
  assert.match(endpoint, /select\('id,date,time,stylist,duration_minutes'\)/);
  const v3=endpoint.slice(endpoint.indexOf('if (SCHEMA_V3)'),endpoint.indexOf('const [bookings, pending]'));
  const legacy=endpoint.slice(endpoint.indexOf('const [bookings, pending]'));
  assert.equal((v3.match(/\.eq\('date', date\)/g) || []).length, 1);
  assert.doesNotMatch(v3,/online_requests/);
  assert.match(v3,/pending:\[\]/);
  assert.equal((legacy.match(/\.eq\('date', date\)/g) || []).length, 2);
  assert.match(endpoint, /res\.json\(\{ bookings: bookings \|\| \[\], pending: pending \|\| \[\] \}\)/);
  assert.match(owner, /\[\.\.\.bookings, \.\.\.pending\]/);
  assert.match(owner, /\[\.\.\.data\.bookings, \.\.\.data\.pending\]/);
  assert.match(read('public/special-hours.js'), /\[\.\.\.availability\.bookings, \.\.\.availability\.pending\]/);
  assert.doesNotMatch(owner, /\/owner\/requests/);
  assert.doesNotMatch(read('public/special-hours.js'), /\/owner\/requests/);
  assert.match(server, /app\.get\('\/owner\/requests', owner/);
});

test('owner RPC command dispatch is allowlisted', () => {
  assert.match(server, /if \(!OWNER_ACTIONS\.has\(action\)\) throw problem/);
  const actions = server.slice(server.indexOf('const OWNER_ACTIONS'), server.indexOf('async function command'));
  for (const action of ['booking_create','booking_update','booking_delete','close','open','hours_list','hours_preview','hours_add','hours_delete','special_booking_create']) {
    assert.ok(actions.includes("'" + action + "'"), action);
  }
  for (const retired of ['request','slots','approve','reject','public_close','public_open']) {
    assert.ok(!actions.includes("'" + retired + "'"), retired);
  }
});

test('atomic special booking is opt-in and does not retry failed mutations', () => {
  assert.match(server,/process\.env\.ATOMIC_SPECIAL_BOOKING === 'true'/);
  const route=server.slice(server.indexOf("app.post('/owner/special-bookings/direct'"),server.indexOf('app.use(express.static'));
  assert.match(route,/if \(ATOMIC_SPECIAL\)/);
  assert.match(route,/supabase\.rpc\('adore_direct_special_v1', \{ p: payload \}\)/);
  const atomic=route.slice(route.indexOf('if (ATOMIC_SPECIAL)'),route.indexOf('const start ='));
  assert.match(atomic,/throw problem/);
  assert.doesNotMatch(atomic,/\.insert\(|catch\s*\(/);
});

test('v3 cutover is opt-in with no mutation fallback and compact calendar counts',()=>{
  assert.match(server,/process\.env\.OWNER_SCHEMA_V3 === 'true'/);
  assert.match(server,/if \(SCHEMA_V3\) return db\(supabase\.rpc\('adore_owner_command_v3'/);
  assert.match(server,/if \(SCHEMA_V3\) return res\.json\(await db\(supabase\.rpc\('adore_calendar_counts_v3'/);
  const route=server.slice(server.indexOf("app.post('/owner/special-bookings/direct'"),server.indexOf('app.use(express.static'));
  const v3=route.slice(route.indexOf('if (SCHEMA_V3)'),route.indexOf('if (ATOMIC_SPECIAL)'));
  assert.match(v3,/adore_direct_special_v3/);
  assert.match(v3,/throw problem/);
  assert.doesNotMatch(v3,/catch\s*\(|\.insert\(|adore_direct_special_v1/);
});
