import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const owner=read('public/online-owner.js');
const special=read('public/special-hours.js');
const server=read('server.js');
const timeline=read('public/booking-timeline.js');
const between=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b);};
const minutes=time=>{const [h,m]=String(time).split(':').map(Number);return h*60+m;};
const blocked=vm.runInNewContext(between(owner,'function blocked(','function requireLogin(')+'\nblocked',{minutes,staffPolicy:true});
const date='2026-12-03';
const rows=[{id:1,date,time:'13:00:00',stylist:'Sindy',duration_minutes:60},{id:2,date,time:'14:30:00',stylist:'Bank',gender:'female',duration_minutes:60}];
test('normal Sindy: reject partial overlap on either side, allow exact boundary',()=>{
  for(const time of ['12:30','13:00','13:30'])assert.equal(blocked(rows,date,time,60,'Sindy'),true);
  for(const time of ['12:00','14:00'])assert.equal(blocked(rows,date,time,60,'Sindy'),false);
  assert.match(owner,/option\.disabled=conflict;/);
});
test('edit: self-exclusion and existing Bank 120-minute reservation remain intact',()=>{
  assert.equal(blocked(rows,date,'13:00',60,'Sindy',1),false);
  assert.equal(blocked(rows,date,'13:30',60,'Sindy',999),true);
  assert.equal(blocked(rows,date,'16:00',60,'Bank'),true);
  assert.match(owner,/option\.disabled=staffPolicy&&unchanged\?false:conflict;/);
});
test('special booking: overlap rejects with same boundaries',()=>{
  const rowConflicts=vm.runInNewContext(between(special,'function rowConflicts(','function ruleBlocks(')+'\nrowConflicts',{staffPolicy:true,specialDuration:()=>60,toMinute:minutes,overlaps:(a,d,b,e)=>a<b+e&&a+d>b});
  assert.equal(rowConflicts(rows[0],date,'Sindy',810),true);
  assert.equal(rowConflicts(rows[0],date,'Sindy',840),false);
  assert.match(special,/option\.disabled = conflict \|\| blocked/);
});
test('API drops caller-provided overlap authorization and removes retry path',()=>{
  const payload=vm.runInNewContext(between(server,'function bookingPayload(','function minuteOf(')+'\nbookingPayload',{STAFF_OPTIONS:true,STAFF_POLICY:true,validDate:()=>true,validTime:()=>true,phone:x=>String(x||''),problem:s=>new Error(s)});
  const p=payload({date,time:'13:30',stylist:'Sindy',name:'Test',gender:'female',service:'ทำสีผม',duration_minutes:60,overlap_token:'a'.repeat(32)});
  assert.equal(Object.hasOwn(p,'overlap_token'),false);
  assert.match(server,/error\.code === 'P0409'/);
  assert.match(server,/code:'BOOKING_CONFLICT'/);
  assert.doesNotMatch(owner,/SINDY_OVERLAP_CONFIRM|canOverride/);
  assert.doesNotMatch(special,/canOverride/);
});
test('date and stylist isolation',()=>{
  assert.equal(blocked(rows,'2026-12-04','13:30',60,'Sindy'),false);
  assert.equal(blocked(rows,date,'13:30',60,'Bank'),false);
});
test('timeline is appended after owner and special hours scripts',()=>{
  assert.match(server,/<script src="\/online-owner\.js"><\/script><script src="\/special-hours\.js"><\/script><script src="\/booking-timeline\.js"><\/script>/);
  assert.match(timeline,/setMode\('list'\)/);
});
