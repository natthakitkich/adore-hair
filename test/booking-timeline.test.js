import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/booking-timeline.js';
const {minute,clock,buildModel}=globalThis.adoreTimelineModel;
const date='2026-12-03';
const b=(stylist,time,duration_minutes,extra={})=>({date,stylist,time,duration_minutes,...extra});
test('empty day and suspended Assist',()=>{const m=buildModel([],date,false,true);assert.deepEqual(m.columns.map(c=>c.name),['Bank','Sindy']);assert.equal(m.count,0);assert.equal(m.start,780);assert.equal(m.end,1320);});
test('stored duration and Bank female reservation policy',()=>{const m=buildModel([b('Bank','13:00',60,{gender:'female'}),b('Bank','15:00',90)],date,false,true);assert.deepEqual(m.columns[0].timed.map(x=>[x.start,x.end]),[[780,900],[900,990]]);assert.equal(m.columns[0].lanes,1);});
test('overlapping Sindy bookings use separate lanes',()=>{const m=buildModel([b('Sindy','13:00',60),b('Sindy','13:30',60),b('Sindy','14:00',60)],date,false,true);assert.equal(m.columns[1].lanes,2);assert.deepEqual(m.columns[1].timed.map(x=>x.lane),[0,1,0]);});
test('historical Assist remains visible; special hours expand bounds',()=>{const m=buildModel([b('Assist','22:00',60),b('Bank','10:30',30)],date,false,true);assert.equal(m.columns[2].name,'Assist');assert.equal(m.start,600);assert.equal(m.end,1380);});
test('unknown duration is never invented and other dates are excluded',()=>{const m=buildModel([b('Bank','13:00',null),b('Bank','bad',60),b('Bank','13:00',60,{date:'2026-12-04'})],date,false,true);assert.equal(m.count,2);assert.equal(m.columns[0].untimed.length,2);assert.equal(m.columns[0].timed.length,0);});
test('time parser and midnight label',()=>{assert.equal(minute('13:30:00'),810);assert.equal(minute('25:00'),null);assert.equal(clock(1440),'00:00 (+1 วัน)');});

test('historical overlap is displayed without dropping existing bookings',()=>{const m=buildModel([b('Sindy','13:00',60,{id:1}),b('Sindy','13:30',60,{id:2,sindy_overlap_confirmed:true})],date,false,true);assert.equal(m.count,2);assert.equal(m.columns[1].lanes,2);assert.equal(m.columns[1].timed[1].booking.sindy_overlap_confirmed,true);});
