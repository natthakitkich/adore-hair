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
  const child=spawn(process.execPath,['server.js'],{env:{PATH:process.env.PATH,HOME:process.env.HOME,PORT:String(port),APP_URL:url,SUPABASE_URL:dbURL,SUPABASE_SERVICE_ROLE_KEY:service,OWNER_PASSWORD:'fixture-only-password-47',OWNER_PIN:pin,SESSION_SECRET:'fixture-only-session-secret-0123456789-abcdef',ATOMIC_SPECIAL_BOOKING:'true',...(options.managed?{MANAGED_OWNER_SESSIONS:'true'}:{}),...(options.verify?{OWNER_DEVICE_VERIFY:'true'}:{}),...(options.audit?{OWNER_BOOKING_AUDIT:'true'}:{}),...(options.v3?{OWNER_SCHEMA_V3:'true'}:{}),...(options.staff?{OWNER_STAFF_POLICY:'true'}:{}),...(options.staffOptions?{OWNER_STAFF_OPTIONS:'true'}:{})},stdio:['ignore','pipe','pipe']});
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
  app=await start({managed:true,audit:true,v3:true,staff:true,staffOptions:true});
  const login=await call(app,'/owner/login',{password:pin});assert.equal(login.status,200);
  const c=login.cookie.split(';')[0];
  assert.equal((await call(app,'/owner/staff-settings',undefined)).status,401);
  assert.equal((await call(app,'/owner/staff-settings',{assist_active:true})).status,401);
  assert.deepEqual((await call(app,'/owner/staff-settings',undefined,c)).body,{assist_active:false});
  assert.equal((await call(app,'/owner/staff-settings',{assist_active:'true'},c)).status,400);
  const p={date:'2036-05-01',time:'13:00:00',stylist:'Bank',gender:'female',name:'Synthetic V5',phone:'',note:'',duration_minutes:60};
  const bank=await call(app,'/bookings',p,c);assert.equal(bank.status,200);assert.equal(bank.body.service,'ตัดผมหญิง');assert.equal(bank.body.duration_minutes,120);
  const changed=await fetch(app.url+'/bookings/'+bank.body.id,{method:'PUT',headers:{Cookie:c,'Content-Type':'application/json'},body:JSON.stringify({...p,gender:'male',service:'forged'})});assert.equal(changed.status,200);assert.equal((await changed.json()).service,'ตัดผมชาย');
  const a={...p,stylist:'Assist',gender:'male',service:'Fixture'};
  assert.equal((await call(app,'/bookings',a,c)).status,409);
  assert.equal((await call(app,'/owner/special-bookings/direct',{...a,time:'09:00:00'},c)).status,409);
  assert.deepEqual((await call(app,'/owner/staff-settings',{assist_active:true},c)).body,{assist_active:true});
  const login2=await call(app,'/owner/login',{password:pin});assert.equal(login2.status,200);const c2=login2.cookie.split(';')[0];
  assert.equal((await call(app,'/owner/availability?date='+p.date,undefined,c2)).body.staff_settings.assist_active,true);
  const assist=await call(app,'/bookings',a,c2);assert.equal(assist.status,200);
  assert.deepEqual((await call(app,'/owner/staff-settings',{assist_active:false},c2)).body,{assist_active:false});
  assert.equal((await call(app,'/owner/availability?date='+p.date,undefined,c)).body.staff_settings.assist_active,false);
  const metadata=await fetch(app.url+'/bookings/'+assist.body.id,{method:'PUT',headers:{Cookie:c,'Content-Type':'application/json'},body:JSON.stringify({...a,name:'Preserved historical'})});assert.equal(metadata.status,200);
  const moved=await fetch(app.url+'/bookings/'+assist.body.id,{method:'PUT',headers:{Cookie:c,'Content-Type':'application/json'},body:JSON.stringify({...a,time:'16:00:00'})});assert.equal(moved.status,409);
  const sp=await call(app,'/owner/special-bookings/direct',{...p,time:'09:00:00',gender:'male'},c);assert.equal(sp.status,201);assert.equal(sp.body.service,'ตัดผมชาย');
  const snapshot=await db('service_role').rpc('adore_emergency_snapshot_v3',{backup_token:'a'.repeat(64),known_hash:null});assert.equal(snapshot.error,null);assert.deepEqual(Object.keys(snapshot.data.tables).sort(),['adore_special_hours','bookings','closed_days']);
  console.log('PASS V5 actual authenticated Express/PostgREST routes, two sessions, Bank automatic service, Assist toggle and old record protection, backup compatibility');
}finally{await app?.stop();await new Promise(r=>proxy.close(r));}
