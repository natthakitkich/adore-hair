import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPinGuard, isFourDigitPin } from '../lib/pin-auth.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const fixture = '7392';

test('PIN validation preserves leading zero and rejects non-string inputs', () => {
  for (const pin of ['0007', fixture]) assert.equal(isFourDigitPin(pin), true);
  for (const invalid of [7392, ['7392'], '', '739', '73920', ' 7392', 'abcd', '7392\n']) {
    assert.equal(isFourDigitPin(invalid), false);
  }
  assert.throws(() => createPinGuard({ pin: 'abc' }));
});

test('valid PIN succeeds; wrong PIN fails', () => {
  const check = createPinGuard({ pin: fixture });
  assert.deepEqual(check(fixture, 'a'), { ok: true });
  assert.deepEqual(check('0000', 'a'), { ok: false, status: 401 });
});

test('five failures per IP block attempts for fifteen minutes', () => {
  let t = 0;
  const check = createPinGuard({ pin: fixture, now: () => t });
  for (let i = 0; i < 5; i++) assert.equal(check('0000', 'a').status, 401);
  assert.deepEqual(check(fixture, 'a'), { ok: false, status: 429, retryAfter: 900 });
  assert.equal(check(fixture, 'b').ok, true);
  t += 15 * MINUTE;
  assert.equal(check(fixture, 'a').ok, true);
});

test('global cap applies across rotating IPs and persists after success', () => {
  let t = 0;
  const check = createPinGuard({ pin: fixture, now: () => t });
  for (let i = 0; i < 9; i++) assert.equal(check('0000', 'ip' + i).status, 401);
  assert.equal(check(fixture, 'trusted').ok, true);
  assert.equal(check('0000', 'last').status, 401);
  assert.equal(check(fixture, 'other').status, 429);
  t += 15 * MINUTE;
  for (let i = 0; i < 10; i++) assert.equal(check('0000', 'next' + i).status, 401);
  t += 15 * MINUTE;
  assert.equal(check(fixture, 'other').status, 429);
  t = DAY + 15 * MINUTE;
  assert.equal(check(fixture, 'other').ok, true);
});
