import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPinGuard, isFourDigitPin } from '../lib/pin-auth.js';
const pin='7392',secret='fixture-only-secret-0123456789-abcdef';
test('strict ASCII PIN validation',()=>{
  for(const s of ['0007',pin])assert.equal(isFourDigitPin(s),true);
  for(const s of [7392, ['7392'],'','739','73920',' 7392','abcd','7392\n'])assert.equal(isFourDigitPin(s),false);
  assert.throws(()=>createPinGuard({pin:'bad',secret,accountAttempt:()=>{}}));
});
test('only pseudonymous client key and match boolean go to store',async()=>{
  const calls=[];
  const check=createPinGuard({pin,secret,accountAttempt:async(...args)=>{calls.push(args);return {status:args[1]?200:401};}});
  assert.deepEqual(await check(pin,'fixture-ip'),{ok:true});
  assert.deepEqual(await check('0000','fixture-ip'),{ok:false,status:401});
  assert.match(calls[0][0],/^[0-9a-f]{64}$/);
  assert.equal(calls[0][0],calls[1][0]);assert.equal(calls[0][1],true);assert.equal(calls[1][1],false);
});
test('durable block is respected across separate guard instances',async()=>{
  let failures=0;
  const accountAttempt=async(_,match)=>failures>=5?{status:429,retry_after:900}:match?{status:200}:(failures++,{status:401});
  const first=createPinGuard({pin,secret,accountAttempt});
  for(let i=0;i<5;i++)assert.equal((await first('0000','a')).status,401);
  const second=createPinGuard({pin,secret,accountAttempt});
  assert.deepEqual(await second(pin,'a'),{ok:false,status:429,retryAfter:900});
});
test('fail closed on store outage or invalid response',async()=>{
  for(const accountAttempt of [async()=>{throw Error('unavailable')},async()=>null,async()=>({status:429,retry_after:-1})]){
    assert.deepEqual(await createPinGuard({pin,secret,accountAttempt})(pin,'a'),{ok:false,status:503});
  }
  assert.equal((await createPinGuard({pin,secret,accountAttempt:async()=>({status:200})})('0000','a')).status,503);
});
