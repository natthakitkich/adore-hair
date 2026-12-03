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
  const child=spawn(process.execPath,['server.js'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:String(port),APP_URL:url,SUPABASE_URL:dbURL,SUPABASE_SERVICE_ROLE_KEY:service,OWNER_PASSWORD:'fixture-only-password-47',OWNER_PIN:pin,SESSION_SECRET:'fixture-only-session-secret-0123456789-abcdef',ATOMIC_SPECIAL_BOOKING:'true',...(options.managed?{MANAGED_OWNER_SESSIONS:'true'}:{}),...(options.verify?{OWNER_DEVICE_VERIFY:'true'}:{}),...(options.audit?{OWNER_BOOKING_AUDIT:'true'}:{}),...(options.v3?{OWNER_SCHEMA_V3:'true'}:{}),...(options.staff?{OWNER_STAFF_POLICY:'true'}:{})},stdio:['ignore','pipe','pipe']});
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
try {
  const client=db('service_role');
  for(const t of ['online_requests','booking_legacy','public_closed_days'])assert.ok((await client.from(t).select('*').limit(1)).error);
  app=await start({managed:true,audit:true,v3:true,staff:process.env.TEST_STAFF_POLICY==='true'});
  const login=await call(app,'/owner/login',{password:pin});assert.equal(login.status,200);
  const c=login.cookie.split(';')[0];
  const p={date:process.env.TEST_STAFF_POLICY==='true'?'2032-06-17':'2032-04-17',time:'13:30:00',stylist:'Bank',gender:'male',name:'Synthetic cleanup API',phone:'',service:'Fixture',note:'',duration_minutes:60};
  const before=await call(app,'/owner/availability?date='+p.date,undefined,c);assert.equal(before.status,200);assert.deepEqual(before.body.pending,[]);
  const b=await call(app,'/bookings',p,c);assert.equal(b.status,200);assert.ok(b.body.id);assert.ok(!Object.hasOwn(b.body,'online_request_id'));assert.equal(b.body.time,'13:30:00');
  for(const time of ['13:15:00','14:00:00','22:30:00'])assert.equal((await call(app,'/bookings',{...p,time},c)).status,409);
  const last=await call(app,'/bookings',{...p,date:process.env.TEST_STAFF_POLICY==='true'?'2032-06-18':'2032-04-18',time:'22:00:00'},c);assert.equal(last.status,200);
  const change=await fetch(app.url+'/bookings/'+b.body.id,{method:'PUT',headers:{Cookie:c,'Content-Type':'application/json'},body:JSON.stringify({...p,name:'Synthetic changed',time:'14:30:00'})});assert.equal(change.status,200);
  const sp=await call(app,'/owner/special-bookings/direct',{...p,time:'09:30:00'},c);assert.equal(sp.status,201);
  const conflict=await call(app,'/owner/special-bookings/direct',{...p,time:'09:45:00'},c);assert.equal(conflict.status,process.env.TEST_STAFF_POLICY==='true'?400:409);
  assert.deepEqual((await call(app,'/owner/requests',undefined,c)).body,[]);
  assert.equal((await call(app,'/calendar-days',undefined,c)).body[p.date],2);
  const del=await fetch(app.url+'/bookings/'+b.body.id,{method:'DELETE',headers:{Cookie:c}});assert.equal(del.status,200);
  const history=await call(app,'/owner/audit',undefined,c);assert.equal(history.status,200);
  assert.equal(history.body.events.filter(e=>e.booking_id===String(b.body.id)).length,3);
  assert.ok(!JSON.stringify(history.body).includes('Synthetic changed'));
  const snap=await client.rpc('adore_emergency_snapshot_v3',{backup_token:'a'.repeat(64),known_hash:null});assert.equal(snap.error,null);assert.deepEqual(Object.keys(snap.data.tables).sort(),['adore_special_hours','bookings','closed_days']);
  assert.ok(snap.data.tables.bookings.every(x=>!Object.hasOwn(x,'online_request_id')));
  if(process.env.TEST_STAFF_POLICY==='true'){
    const p2={...p,date:'2035-05-01',time:'13:00:00',stylist:'Sindy',gender:'female'};
    const first=await call(app,'/bookings',p2,c);assert.equal(first.status,200);assert.equal(first.body.duration_minutes,60);
    const pending=await call(app,'/bookings',{...p2,time:'13:30:00'},c);assert.equal(pending.status,409);assert.equal(pending.body.code,'SINDY_OVERLAP_CONFIRM');
    const accepted=await call(app,'/bookings',{...p2,time:'13:30:00',overlap_token:pending.body.overlap_token},c);assert.equal(accepted.status,200);assert.equal(accepted.body.sindy_overlap_confirmed,true);
    const duplicate=await call(app,'/bookings',{...p2,overlap_token:pending.body.overlap_token},c);assert.equal(duplicate.status,409);assert.notEqual(duplicate.body.code,'SINDY_OVERLAP_CONFIRM');
    const female=await call(app,'/bookings',{...p2,stylist:'Bank'},c);assert.equal(female.status,200);assert.equal(female.body.duration_minutes,120);
    const blocked=await call(app,'/bookings',{...p2,stylist:'Bank',time:'14:30:00',gender:'male'},c);assert.equal(blocked.status,409);
    console.log('PASS enabled policy through Express and real PostgREST');
  }
  console.log('PASS actual Phase 2 server on physically cleaned schema: managed login, create, update, special, conflict, delete, audit, calendar and backup');
}finally{await app?.stop();await new Promise(r=>proxy.close(r));}
