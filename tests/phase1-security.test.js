import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createManagedSessions,deviceLabel} from '../lib/managed-sessions.js';
import {securityHeaders} from '../lib/security-headers.js';
const secret='fixture-only-secret-not-production-0123456789';
test('managed session stores digest, rejects legacy and revokes current',async()=>{
  const records=new Map();
  const calls=[];
  const s=createManagedSessions({secret,rpc:async a=>{
    calls.push(a);
    if(a.p_action==='create'){records.set(a.p_key,a.p_label);return {status:200};}
    if(!records.has(a.p_key))return {status:401};
    if(a.p_action==='logout')records.delete(a.p_key);
    if(a.p_action==='revoke_all')records.clear();
    if(a.p_action==='list')return {status:200,devices:[{label:'fixture',current:true}]};
    return {status:200};
  }});
  assert.equal(await s.check('adore_session=123.legacy.sig'),null);
  const token=await s.create('Fixture');
  assert.match(token,/^v2\.[a-f0-9]{64}$/);
  assert.notEqual(calls[0].p_key,token.slice(3));
  const cookie='adore_session='+token;
  const checked=await s.check(cookie);assert.ok(checked);
  assert.equal(await s.check(cookie+'; '+cookie),null);
  assert.equal((await s.list(checked.key)).devices.length,1);
  await s.logout(cookie);assert.equal(await s.check(cookie),null);
  const next=await s.create('Fixture');const nextCookie='adore_session='+next;
  await s.revokeAll((await s.check(nextCookie)).key);assert.equal(await s.check(nextCookie),null);
});
test('store outage fails closed',async()=>{
  const s=createManagedSessions({secret,rpc:async()=>{throw Error('outage')}});
  await assert.rejects(s.create('Fixture'));
  await assert.rejects(s.check('adore_session=v2.'+'a'.repeat(64)));
  await assert.rejects(s.logout('adore_session=v2.'+'a'.repeat(64)));
});
test('device labels are bounded coarse categories, not full user agent',()=>{
  assert.equal(deviceLabel('Mozilla iPhone Safari customer-identifier'),'iOS/iPadOS / Safari');
  assert.equal(deviceLabel('secret custom identifier'),'Other / Browser');
});
test('CSP blocks inline scripts and embedding while keeping existing styles/fonts',()=>{
  const h=securityHeaders(true);assert.equal(h['X-Frame-Options'],'DENY');
  assert.match(h['Content-Security-Policy'],/script-src 'self';/);
  assert.match(h['Content-Security-Policy'],/frame-ancestors 'none'/);
  assert.doesNotMatch(h['Content-Security-Policy'],/unsafe-eval/);
  assert.equal(h['Strict-Transport-Security'],'max-age=86400');
  assert.equal(securityHeaders(false)['Strict-Transport-Security'],undefined);
});
