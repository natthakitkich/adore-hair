import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer, request } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createClient } from '@supabase/supabase-js';

const jwtSecret='fixture-only-jwt-secret-not-a-real-credential-1234';
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
function token(role){
  const body=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role,exp:Math.floor(Date.now()/1000)+3600});
  return body+'.'+createHmac('sha256',jwtSecret).update(body).digest('base64url');
}
const service=token('service_role'),pin='7392';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const proxy=createServer((req,res)=>{
  if(!req.url.startsWith('/rest/v1/')){res.writeHead(404);res.end();return;}
  const headers={...req.headers,host:'127.0.0.1:54321'};
  const upstream=request({hostname:'127.0.0.1',port:54321,path:req.url.slice('/rest/v1'.length),method:req.method,headers},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
  });
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
  req.pipe(upstream);
});
proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
const dbURL='http://127.0.0.1:'+proxy.address().port;
const db=role=>createClient(dbURL,token(role),{auth:{persistSession:false,autoRefreshToken:false}});
async function freePort(){
  const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function start(options={}){
  const port=await freePort(),url='http://127.0.0.1:'+port;
  const child=spawn(process.execPath,['server.js'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:String(port),APP_URL:url,SUPABASE_URL:dbURL,SUPABASE_SERVICE_ROLE_KEY:service,OWNER_PASSWORD:'fixture-only-password-47',OWNER_PIN:pin,SESSION_SECRET:'fixture-only-session-secret-0123456789-abcdef',ATOMIC_SPECIAL_BOOKING:'true',...(options.managed?{MANAGED_OWNER_SESSIONS:'true'}:{}),...(options.verify?{OWNER_DEVICE_VERIFY:'true'}:{}),...(options.audit?{OWNER_BOOKING_AUDIT:'true'}:{}),...(options.v3?{OWNER_SCHEMA_V3:'true'}:{})},stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  const stop=async()=>{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit');}};
  for(let i=0;i<100;i++){
    if(child.exitCode!==null||child.signalCode!==null)throw Error('Test server exited: '+logs);
    try{if((await fetch(url+'/health')).ok)return {url,stop};}catch{}
    await sleep(100);
  }
  await stop();throw Error('Test server startup timed out');
}
async function call(app,path,body,cookie){
  const r=await fetch(app.url+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie'),retry:r.headers.get('retry-after')};
}
let app;
try{
  for(const role of ['anon','authenticated']){
    const client=db(role);
    const p=await client.rpc('adore_pin_attempt_v1',{p_client:'a'.repeat(64),p_matches:true});
    assert.ok(p.error,role+' unexpectedly allowed PIN RPC');
    const audit=await client.rpc('adore_booking_audit_list_v1',{p_before_id:null,p_limit:50});assert.ok(audit.error,role+' unexpectedly allowed audit RPC');
    const sessions=await client.rpc('adore_owner_session_v1',{p_action:'check',p_key:'a'.repeat(64)});
    assert.ok(sessions.error,role+' unexpectedly allowed session RPC');
    const b=await client.rpc('adore_direct_special_v1',{p:{}});
    assert.ok(b.error,role+' unexpectedly allowed booking RPC');
    for(const [name,args] of [['adore_calendar_counts_v3',{}],['adore_owner_command_v3',{p_action:'hours_list',p:{date:'2031-01-01'}}],['adore_direct_special_v3',{p:{}}],['adore_emergency_snapshot_v3',{backup_token:'a'.repeat(64)}]]){
      assert.ok((await client.rpc(name,args)).error,role+' unexpectedly allowed '+name);
    }
    const q=await client.from('bookings').select('id');
    assert.ok(q.error||q.data.length===0,role+' unexpectedly read booking records');
  }
  const access=await db('service_role').from('online_requests').select('id,date,time,stylist,duration_minutes').eq('date','2030-01-01').eq('status','pending');
  assert.equal(access.error,null);assert.equal(access.data.length,1);
  console.log('PASS actual PostgREST JWT role permissions');
  app=await start({audit:true});
  assert.equal((await call(app,'/owner/audit')).status,401);
  const login=await call(app,'/owner/login',{password:pin});
  assert.equal(login.status,200);assert.ok(login.cookie);
  const cookie=login.cookie.split(';')[0];
  const availability=await call(app,'/owner/availability?date=2030-01-01',undefined,cookie);
  assert.equal(availability.status,200);assert.equal(availability.body.pending.length,1);
  assert.equal('phone' in availability.body.pending[0],false);
  const p={date:'2030-01-06',time:'10:00:00',stylist:'Bank',gender:'male',name:'Fixture API',service:'ตัดผมชาย',duration_minutes:60};
  const first=await call(app,'/owner/special-bookings/direct',p,cookie);
  assert.equal(first.status,201);assert.equal(first.body.is_special,true);
  const second=await call(app,'/owner/special-bookings/direct',{...p,time:'10:30:00'},cookie);
  assert.equal(second.status,409);assert.equal(second.body.code,'BOOKING_CONFLICT');
  const stored=await db('service_role').from('bookings').select('id').eq('date',p.date);
  assert.equal(stored.error,null);assert.equal(stored.data.length,1);
  const history=await call(app,'/owner/audit',undefined,cookie);
  assert.equal(history.status,200);assert.ok(history.body.events.some(e=>e.booking_id===String(first.body.id)&&e.action==='INSERT'));
  assert.equal(history.body.events.some(e=>Object.hasOwn(e,'name')||Object.hasOwn(e,'note')||Object.hasOwn(e,'phone')),false);
  assert.equal(JSON.stringify(history.body).includes('Fixture API'),false);
  assert.equal((await call(app,'/owner/audit?before=9223372036854775808',undefined,cookie)).status,400);
  assert.equal((await call(app,'/owner/audit?before=1&before=2',undefined,cookie)).status,400);
  console.log('PASS authenticated audit API, private fields absent, atomic booking logged and cursor validation');
  // V3 runs through real PostgREST; retired pending slot is intentionally ignored.
  await app.stop();app=await start({audit:true,v3:true});
  const auth3=await call(app,'/owner/login',{password:pin});assert.equal(auth3.status,200);
  const c3=auth3.cookie.split(';')[0];
  const a3=await call(app,'/owner/availability?date=2030-01-01',undefined,c3);
  assert.equal(a3.status,200);assert.deepEqual(a3.body.pending,[]);
  assert.deepEqual((await call(app,'/owner/requests',undefined,c3)).body,[]);
  const v3p={...p,date:'2030-01-01',time:'17:00:00',name:'Synthetic v3'};
  const regular=await call(app,'/bookings',v3p,c3);assert.equal(regular.status,200);
  assert.ok(regular.body.id);assert.ok(!Object.hasOwn(regular.body,'online_request_id'));
  const counts=await call(app,'/calendar-days',undefined,c3);assert.equal(counts.status,200);assert.equal(counts.body[v3p.date],a3.body.bookings.length+1);
  const conflict3=await call(app,'/owner/special-bookings/direct',{...v3p,time:'17:30:00'},c3);assert.equal(conflict3.status,409);
  const direct3=await call(app,'/owner/special-bookings/direct',{...v3p,date:'2031-09-17',time:'09:30:00'},c3);assert.equal(direct3.status,201);
  const backup3=await db('service_role').rpc('adore_emergency_snapshot_v3',{backup_token:'a'.repeat(64),known_hash:null});
  assert.equal(backup3.error,null);assert.deepEqual(Object.keys(backup3.data.tables).sort(),['adore_special_hours','bookings','closed_days']);
  assert.ok(backup3.data.tables.bookings.every(x=>!Object.hasOwn(x,'online_request_id')));
  const same=await db('service_role').rpc('adore_emergency_snapshot_v3',{backup_token:'a'.repeat(64),known_hash:backup3.data.hash});
  assert.equal(same.error,null);assert.equal(same.data.unchanged,true);assert.ok(!Object.hasOwn(same.data,'tables'));
  console.log('PASS real gateway v3 owner booking, atomic collision, calendar aggregation, three-table backup and hash');
  // Managed mode rejects legacy cookies, reuses durable PIN accounting and persists sessions.
  await app.stop();app=await start({managed:true,verify:true,audit:true});
  assert.equal((await call(app,'/owner/session',undefined,cookie)).status,401);
  assert.equal((await call(app,'/owner/login',{password:pin,device_password:'wrong'})).status,401);
  const login1=await call(app,'/owner/login',{password:pin,device_password:'fixture-only-password-47'});
  const login2=await call(app,'/owner/login',{password:pin,device_password:'fixture-only-password-47'});
  assert.equal(login1.status,200);assert.equal(login2.status,200);
  const c1=login1.cookie.split(';')[0],c2=login2.cookie.split(';')[0];
  assert.match(c1,/adore_session=v2\.[a-f0-9]{64}/);
  assert.equal((await call(app,'/owner/session',undefined,c1)).status,200);
  await app.stop();app=await start({managed:true,verify:true,audit:true});
  const list=await call(app,'/owner/devices',undefined,c1);
  assert.equal(list.status,200);assert.equal(list.body.devices.length,2);
  const other=list.body.devices.find(x=>!x.current);assert.ok(other);assert.equal('session_key' in other,false);
  assert.equal((await call(app,'/owner/devices/revoke',{id:other.id},c1)).status,200);
  assert.equal((await call(app,'/owner/session',undefined,c2)).status,401);
  assert.equal((await call(app,'/owner/audit',undefined,c2)).status,401);
  assert.equal((await call(app,'/owner/devices/revoke-all',{},c1)).status,200);
  assert.equal((await call(app,'/owner/session',undefined,c1)).status,401);
  console.log('PASS real gateway managed sessions, additional credential, persistence, device revocation and global logout');
  await app.stop();app=await start();
  // One incorrect additional credential was counted by the existing durable PIN guard.
  for(let i=0;i<4;i++)assert.equal((await call(app,'/owner/login',{password:'0000'})).status,401);
  await app.stop();app=await start();
  const blocked=await call(app,'/owner/login',{password:pin});
  assert.equal(blocked.status,429);assert.ok(Number(blocked.retry)>0);
  console.log('PASS actual Express -> Supabase JS -> PostgREST -> PostgreSQL availability, atomic booking, PIN persistence across restart');
}finally{
  await app?.stop();
  await new Promise(r=>proxy.close(r));
}
