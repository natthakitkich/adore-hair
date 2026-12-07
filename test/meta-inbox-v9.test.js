import test from 'node:test';
import assert from 'node:assert/strict';
import {extractCandidate,metaSettings,makeMetaInbox} from '../lib/meta-inbox-v9.js';
const now=Date.parse('2026-12-07T08:00:00Z');
const msg=(message,id='customer',offset=0)=>({message,from:{id,name:'Test'},created_time:new Date(now+offset).toISOString()});
const accounts=new Set(['page','ig']);
test('extract explicit facts without inventing missing fields',()=>{
 const x=extractCandidate([msg('จองคิว Bank 2026-12-10 13:30 ตัดผมชาย\nชื่อ: สมชาย\n0891234567')],accounts,'messenger','t',now);
 assert.equal(x.needs_review,true);assert.deepEqual(x.suggested,{name:'สมชาย',phone:'0891234567',date:'2026-12-10',time:'13:30',stylist:'Bank',service:'ตัดผมชาย'});
});
test('relative/ambiguous dates never become confirmed bookings, cancellations and old threads ignored',()=>{
 const x=extractCandidate([msg('จองพรุ่งนี้ 13:30 หรือ 15:30'),msg('ได้ค่ะ','page')],accounts,'instagram','t',now);
 assert.equal(x.suggested.date,'2026-12-08');assert.equal(x.suggested.time,'');assert.equal(x.ambiguous,true);assert.equal(x.possible_reply,true);
 assert.equal(extractCandidate([msg('จองคิว', 'customer',-1000),msg('ยกเลิกคิว')],accounts,'messenger','t',now),null);
 assert.equal(extractCandidate([msg('จองคิว','customer',-31*86400000)],accounts,'messenger','t',now),null);
 assert.equal(extractCandidate([msg('จองคิว','page')],accounts,'messenger','t',now),null);
});
const settings=metaSettings({OWNER_META_INBOX:'true',META_APP_ID:'123',META_APP_SECRET:'synthetic-secret-12345',META_PAGE_ID:'456',META_INBOX_KEY:'a'.repeat(64)},new URL('https://example.com'));
test('OAuth state is bound to initiating session; encrypted shared connection serves other devices',async()=>{
 let calls=[],connection=null,rows=[];
 const store=async(action,p)=>{
  if(action==='status')return {connected:!!connection,page:connection?.page_name,instagram:connection?.instagram_name,count:rows.length};
  if(action==='connect'){if(connection)return {status:409};connection=p;return {status:200};}
  if(action==='claim')return connection?{status:200,encrypted:connection.encrypted,generation:'g',lease:'l'}:{status:409};
  if(action==='publish'){rows=p.candidates;return {status:200};}
  if(action==='list')return {status:200,candidates:rows,warnings:[]};
  if(action==='disconnect'){connection=null;rows=[];return {status:200};}
  throw Error(action);
 };
 const fetcher=async(url,options)=>{calls.push({url,options});const path=url.pathname;
 const data=path.endsWith('/oauth/access_token')?{access_token:'user-token'}:path.endsWith('/me/accounts')?{data:[{id:'456',name:'Shop',tasks:['MESSAGING'],access_token:'page-token',instagram_business_account:{id:'789',username:'shop'}}]}:path.endsWith('/debug_token')?{data:{is_valid:true,app_id:'123',expires_at:0,data_access_expires_at:0}}:{data:[{id:'thread',messages:{data:[msg('จองคิว 2026-12-10 13:30')]}}]};
 return {ok:true,json:async()=>data};};
 const inbox=makeMetaInbox({settings,store,fetcher,clock:()=>now,random:()=> 'secure-state'});
 const start=inbox.start('owner-a');assert.equal(new URL(start.url).hostname,'www.facebook.com');
 assert.equal(inbox.callback({state:'wrong',code:'x'}),false);
 assert.equal(inbox.callback({state:'secure-state',code:'test-code'}),true);
 assert.equal(inbox.callback({state:'secure-state',code:'replay'}),false);
 assert.equal((await inbox.finish('owner-b')).connected,false);assert.equal(calls.length,0);
 const connected=await inbox.finish('owner-a');assert.equal(connected.connected,true);assert.equal(connected.instagram,'shop');assert.ok(!JSON.stringify(connected).includes('page-token'));assert.ok(!JSON.stringify(connection).includes('page-token'));
 // A new service instance can decrypt and scan the same persisted connection.
 const other=makeMetaInbox({settings,store,fetcher,clock:()=>now});
 assert.equal((await other.status()).connected,true);
 await other.scan();const result=await other.candidates();assert.equal(result.candidates.length,2);assert.ok(!JSON.stringify(result).includes('page-token'));
 assert.match(result.candidates[0].revision,/^[0-9a-f]{64}$/);
 assert.equal((await other.disconnect()).connected,false);assert.equal((await inbox.status()).connected,false);
});
test('feature gate and missing credentials refuse provider access',()=>{
 const missing=metaSettings({},new URL('https://example.com'));assert.equal(missing.configured,false);assert.throws(()=>makeMetaInbox({settings:missing}).start('a'));
});

test('Thai dates use message Bangkok day, including Buddhist year and Thai digits',()=>{
 const sent=Date.parse('2026-12-07T18:30:00Z'),scan=sent+48*3600000;
 const m={message:'จองพรุ่งนี้ บ่าย ๒ โมงครึ่ง',from:{id:'customer'},created_time:new Date(sent).toISOString()};
 const x=extractCandidate([m],accounts,'messenger','t',scan);
 assert.equal(x.suggested.date,'2026-12-09');assert.equal(x.suggested.time,'14:30');
 const y=extractCandidate([msg('จอง ๑๐ ธ.ค. ๒๕๖๙ 14 นาฬิกา 30 นาที')],accounts,'messenger','t',now);
 assert.equal(y.suggested.date,'2026-12-10');assert.equal(y.suggested.time,'14:30');
 const z=extractCandidate([msg('จอง 10 ธ.ค. 2569 บ่าย 2 โมง 15 นาที')],accounts,'messenger','t',now);
 assert.equal(z.suggested.time,'14:15');
});
test('ambiguous or invalid dates and times are not guessed',()=>{
 const x=extractCandidate([msg('จองวันนี้หรือพรุ่งนี้ 2 โมง')],accounts,'messenger','t',now);
 assert.equal(x.suggested.date,'');assert.equal(x.suggested.time,'');assert.equal(x.ambiguous,true);
 const y=extractCandidate([msg('จอง 31 ก.พ. 2570')],accounts,'messenger','t',now);
 assert.equal(y.suggested.date,'');
});
