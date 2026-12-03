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
  assert.ok(owner.includes("call('/owner/requests'"));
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
  assert.match(owner, /call\('\/owner\/requests'\)/);
  assert.doesNotMatch(server, /href="\/online\.css"/);
});
