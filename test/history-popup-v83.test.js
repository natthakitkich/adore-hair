import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('server.js');
const route=source.slice(source.indexOf("app.get('/owner/audit'"),source.indexOf("app.get('/owner/devices'"));
test('legacy events join exact booking IDs only, preserve original snapshots and deletion records',async()=>{
 const events=[
  {id:'1',booking_id:'10',action:'INSERT',booking_date:'2026-01-01',stylist:'Bank'},
  {id:'2',booking_id:'11',action:'DELETE'},
  {id:'3',booking_id:'12',action:'UPDATE',after_data:{name:'old snapshot'},device_id:'device'},
  {id:'4',booking_id:'13',action:'UPDATE'},
  {id:'5',booking_id:'invalid',action:'INSERT'}
 ];
 let requested,selected,response,handler;
 const supabase={rpc:()=>({events,next_cursor:null}),from:table=>{assert.equal(table,'bookings');return{select:fields=>{selected=fields;return{in:(key,ids)=>{assert.equal(key,'id');requested=ids;return [{id:10,name:'Current',service:'Cut',phone:'private'}]}}}}}};
 new Function('app','owner','route','BOOKING_AUDIT','HISTORY_V8','db','supabase','problem',route)({get:(_path,_owner,fn)=>handler=fn},null,x=>x,true,true,async x=>x,supabase,m=>Error(m));
 await handler({query:{}},{json:x=>{response=x;}});
 assert.deepEqual(requested,['10','13']);assert.equal(selected,'id,name,service');
 assert.deepEqual(response.events[0].current_booking,{name:'Current',service:'Cut'});
 assert.equal(response.events[0].booking_date,'2026-01-01');
 assert.equal(response.events[1].current_booking,null);
 assert.deepEqual(response.events[2].after_data,{name:'old snapshot'});
 assert.equal(response.events[2].current_booking,null);
 assert.equal(response.events[3].current_booking,null);
});
test('history shows current-data provenance without adding duration',()=>{
 const s=read('public/owner-audit.js');const snippet=s.slice(s.indexOf('  const fields='),s.indexOf('  async function load'));
 const make=(tag,text,cls)=>({tag,text,cls,dataset:{},children:[],append(...x){this.children.push(...x)}});
 const render=new Function('make','v8','dialog',snippet+'\nreturn compactEntry;')(make,true,{classList:{add(){}}});
 const collect=n=>[n.text,...n.children.flatMap(collect)].filter(Boolean).join('\n');
 const base={booking_id:'375',event_at:'2026-12-07T07:20:00Z',booking_date:'2026-12-08',booking_time:'13:00',stylist:'Bank',action:'UPDATE',changed_fields:['duration_minutes']};
 const old=collect(render({...base,current_booking:{name:'Current',service:'Cut'}}));
 assert.match(old,/Current · Bank · Cut/);assert.match(old,/ชื่อ\/บริการจากคิวปัจจุบัน/);assert.doesNotMatch(old,/ระยะเวลา/);
 const newer=collect(render({...base,after_data:{name:'Original',service:'Style'},device_id:'12345678',device_name:'Phone'}));
 assert.match(newer,/Original · Bank · Style/);assert.doesNotMatch(newer,/ชื่อ\/บริการจากคิวปัจจุบัน/);
 const deleted=collect(render({...base,action:'DELETE'}));assert.match(deleted,/ไม่ทราบชื่อลูกค้า/);
});
