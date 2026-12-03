import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSearch,findSlots,bangkokNow,addDays} from '../lib/free-slots.js';
const now=new Date('2026-12-03T05:30:15Z');
const opts=(staff='Bank',gender='male',start='2026-12-03',days='7',assist=false)=>normalizeSearch({staff,gender,start,days},now,assist);
const empty={bookings:[],closedDays:[],rules:[]};
const booking=(date,time,stylist,gender='male',duration_minutes=60)=>({date,time,stylist,gender,duration_minutes});
const rule=(date,stylist,start_min,end_min,kind='closed')=>({date,stylist,start_min,end_min,kind});
function times(search,data,date=search.start){return findSlots(search,{...empty,...data}).days.find(x=>x.date===date)?.times||[];}
test('Bangkok clock/date and strict range validation',()=>{
 assert.deepEqual(bangkokNow(now),{date:'2026-12-03',minute:750.25});
 assert.equal(bangkokNow(new Date('2026-12-03T17:01:00Z')).date,'2026-12-04');
 assert.equal(addDays('2026-12-31',1),'2027-01-01');
 for(const query of [{days:'31'},{days:['7','30']},{start:'2026-02-30'},{start:'2026-12-02'},{start:'2027-12-04'},{staff:'Assist'},{staff:'unknown'},{staff:'Bank',gender:'unknown'}])assert.throws(()=>normalizeSearch({staff:'Bank',gender:'male',...query},now,false));
 assert.equal(opts('Assist','male','2026-12-03','7',true).duration,60);
});
test('normal starts every 30 minutes including existing last start at 22:00',()=>{
 const t=times(opts(),empty);assert.equal(t.length,19);assert.equal(t[0],'13:00:00');assert.equal(t.at(-1),'22:00:00');
 assert.equal(findSlots(opts('Sindy','female','2026-12-31','30'),empty).end,'2027-01-29');
});
test('past starts omitted by Bangkok time including seconds; today after closing returns no slots',()=>{
 const a=normalizeSearch({staff:'Bank',gender:'male'},new Date('2026-12-03T06:00:01Z'));
 assert.equal(times(a,empty)[0],'13:30:00');
 const b=normalizeSearch({staff:'Sindy'},new Date('2026-12-03T15:01:00Z'));
 assert.deepEqual(times(b,empty),[]);
});
test('Bank female requires two hours and historic female bookings occupy at least 120 minutes',()=>{
 const data={bookings:[booking('2026-12-03','15:00:00','Bank','female',60)]};
 const male=times(opts(),data),female=times(opts('Bank','female'),data);
 assert(male.includes('14:00:00'));assert(!male.includes('14:30:00'));assert(!male.includes('16:30:00'));assert(male.includes('17:00:00'));
 assert(female.includes('13:00:00'));assert(!female.includes('13:30:00'));assert(!female.includes('16:30:00'));assert(female.includes('17:00:00'));
});
test('closed shop and partial/full stylist closures; other stylist and extra hours do not block',()=>{
 const data={closedDays:[{date:'2026-12-04'}],rules:[rule('2026-12-03','Sindy',900,960),rule('2026-12-05','Sindy',0,1440),rule('2026-12-03','Bank',780,1440),rule('2026-12-03','Sindy',780,900,'extra')]};
 const result=findSlots(opts('Sindy'),{...empty,...data});
 assert(!result.days.some(d=>d.date==='2026-12-04'||d.date==='2026-12-05'));
 const t=result.days[0].times;assert(t.includes('14:00:00'));assert(!t.includes('14:30:00'));assert(t.includes('16:00:00'));
});
test('Sindy does not allow new overlaps; historical long and special appointments block entire duration',()=>{
 const data={bookings:[booking('2026-12-03','14:30','Sindy','female',180),booking('2026-12-03','18:00','Bank')]};
 const t=times(opts('Sindy'),data);assert(t.includes('13:30:00'));assert(!t.includes('14:00:00'));assert(!t.includes('17:00:00'));assert(t.includes('17:30:00'));
});
test('cross-midnight legacy bookings respected; next-day closure at exact boundary not overlap',()=>{
 const data={bookings:[booking('2026-12-03','23:30','Bank','male',120),booking('2026-12-03','23:00','Bank','male',60)],rules:[rule('2026-12-04','Bank',0,60)]};
 assert(!times(opts('Bank','female'),data).includes('22:00:00'));
 assert(times(opts('Bank','female'),{rules:data.rules}).includes('22:00:00'));
});
test('invalid stored duration fails closed rather than showing invented slots',()=>{
 assert.throws(()=>times(opts(),{bookings:[booking('2026-12-03','15:00','Bank','male',null)]}));
});
test('search output exposes only slot dates/times and parameters, not customer metadata',()=>{
 const result=findSlots(opts('Bank'),{...empty,bookings:[{...booking('2026-12-03','15:00','Bank'),name:'PRIVATE',phone:'PRIVATE',note:'PRIVATE'}]});
 assert(!JSON.stringify(result).includes('PRIVATE'));assert.deepEqual(Object.keys(result.days[0]),['date','times']);
});
