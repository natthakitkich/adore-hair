import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFixture } from './fixture.mjs';

const PASSWORD='fixture-only-password-47';
const PIN='7392';
const SECRET='fixture-only-session-secret-0123456789-abcdef';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){
  const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');
  const port=s.address().port;await new Promise(r=>s.close(r));return port;
}
async function startApp(cwd,pin=false,atomic=false,trusted='',managed=false,verify=false,audit=false,v3=false,staff=false,staffOptions=false){
  const fixture=await startFixture(v3);
  const port=await freePort();
  const url='http://127.0.0.1:'+port;
  // Deliberately do not inherit any production credentials.
  const env={PATH:process.env.PATH,HOME:process.env.HOME,PORT:String(port),APP_URL:url,SUPABASE_URL:fixture.url,SUPABASE_SERVICE_ROLE_KEY:'fixture-key-not-a-real-credential',OWNER_PASSWORD:PASSWORD,SESSION_SECRET:SECRET,...(pin?{OWNER_PIN:PIN}:{}),...(atomic?{ATOMIC_SPECIAL_BOOKING:'true'}:{}),...(trusted?{TRUSTED_PROXY_CIDRS:trusted}:{}),...(managed?{MANAGED_OWNER_SESSIONS:'true'}:{}),...(verify?{OWNER_DEVICE_VERIFY:'true'}:{}),...(audit?{OWNER_BOOKING_AUDIT:'true'}:{}),...(v3?{OWNER_SCHEMA_V3:'true'}:{}),...(staff?{OWNER_STAFF_POLICY:'true'}:{}),...(staffOptions?{OWNER_STAFF_OPTIONS:'true'}:{})};
  const child=spawn(process.execPath,['server.js'],{cwd,env,stdio:['ignore','pipe','pipe']});
  let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
  const stop=async()=>{if(child.exitCode===null){child.kill();await once(child,'exit');}await fixture.close();};
  try{
    for(let i=0;i<100;i++){
      if(child.exitCode!==null)throw Error('Server exited: '+logs);
      try{if((await fetch(url)).ok)return {url,fixture,stop};}catch{}
      await sleep(100);
    }
    throw Error('Server startup timed out: '+logs);
  }catch(e){await stop();throw e;}
}
async function json(url,path,options={}){
  const response=await fetch(url+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});
  return {status:response.status,body:await response.json().catch(()=>null),cookie:response.headers.get('set-cookie'),retry:response.headers.get('retry-after')};
}
function waitFor(page,selector,condition){
  return page.waitForFunction(({selector,condition})=>{
    const el=document.querySelector(selector);
    if(!el)return false;
    if(condition==='enabled')return !el.disabled&&!!el.value;
    if(condition==='hidden')return el.classList.contains('hidden');
    if(condition==='visible')return !el.classList.contains('hidden');
    return el.textContent.includes(condition);
  },{selector,condition});
}
async function settled(page,v3=false){
  await waitFor(page,'#time','enabled');
  await waitFor(page,'#list','Fixture Existing');
  await page.waitForFunction(v3=>[...document.querySelectorAll('#time option')].some(x=>x.value==='17:00:00'&&x.disabled===!v3),v3);
  await page.evaluate(()=>document.fonts.ready);
}
const selectors=['#calendarDays','.calendarStats','.summary','#bookingForm','#time','#serviceChoice','#ownerChatName','#bookingSubmitBtn','#list','#shDisclosure'];
async function layout(page){
  return page.evaluate(selectors=>Object.fromEntries(selectors.map(s=>{
    const el=document.querySelector(s),r=el.getBoundingClientRect(),c=getComputedStyle(el);
    return [s,{x:Math.round(r.x),y:Math.round(r.y+scrollY),width:Math.round(r.width),height:Math.round(r.height),font:c.fontFamily,fontSize:c.fontSize,color:c.color,background:c.backgroundColor,borderRadius:c.borderRadius,display:c.display}];
  })),selectors);
}
async function openPage(browser,app,size,v3=false){
  const context=await browser.newContext({viewport:size,timezoneId:'Asia/Bangkok',locale:'th-TH',reducedMotion:'reduce'});
  // All page requests must target the local test server. No external fonts or services.
  await context.route('**/*',route=>new URL(route.request().url()).origin===app.url?route.continue():route.abort());
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(app.url);
  await page.locator('#pin').fill(PASSWORD);
  await page.locator('#loginBtn').click();
  await waitFor(page,'#loginOverlay','hidden');
  await settled(page,v3);
  assert.deepEqual(errors,[],'browser errors on initialization');
  return {context,page,errors};
}
async function exercise(page,fixture){
  const isV3=await page.evaluate(()=>document.documentElement.dataset.ownerSchemaV3==='true');
  if(isV3){
    const slots=await page.locator('#time option').evaluateAll(opts=>opts.map(o=>({value:o.value,disabled:o.disabled})));
    assert.equal(slots.length,19);assert.equal(slots[0].value,'13:00:00');assert.equal(slots.at(-1).value,'22:00:00');
    assert.equal(slots.find(o=>o.value==='13:30:00').disabled,false);
    assert.equal(slots.find(o=>o.value==='14:30:00').disabled,true);
  }
  await page.locator('#time').selectOption(isV3?'13:30:00':'13:00:00');
  await page.locator('#name').fill('Fixture New');
  await page.locator('label[for="g-male"]').click();
  await page.locator('#serviceChoice').selectOption('ตัดผมชาย');
  await page.locator('#ownerChatName').fill('Fixture Chat');
  await page.locator('label[for="ownerDeposit-yes"]').click();
  await page.locator('#note').fill('Fixture note');
  // Reject one synthetic submission and verify it never produces a success toast.
  await page.route('**/bookings',async route=>{
    if(route.request().method()==='POST')await route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:'Fixture conflict'})});
    else await route.continue();
  });
  await page.locator('#bookingSubmitBtn').click();
  await page.locator('#toast.show').waitFor();
  assert.equal(await page.locator('#toast').getAttribute('data-kind'),'notice');
  assert.match(await page.locator('#toast').textContent(),/Fixture conflict/);
  assert.ok(!fixture.bookings.some(r=>r.name==='Fixture New'));
  await page.unroute('**/bookings');
  await page.locator('#bookingSubmitBtn').click();
  await page.locator('#toast[data-kind="success"].show').waitFor();
  assert.match(await page.locator('#toast').textContent(),/จองคิวสำเร็จแล้ว[\s\S]*Fixture New/);
  const toastBounds=await page.locator('#toast').boundingBox();
  assert.ok(toastBounds && toastBounds.y>=0 && toastBounds.y+toastBounds.height<=page.viewportSize().height);
  assert.equal(await page.locator('#toast').evaluate(el=>getComputedStyle(el).opacity),'1');
  await waitFor(page,'#list','Fixture New');
  await page.locator('#toast').waitFor({state:'hidden',timeout:6000});
  console.log('PASS visible success toast, failed booking notice, automatic dismissal '+page.viewportSize().width);
  const row=fixture.bookings.find(r=>r.name==='Fixture New');
  assert.ok(row);assert.equal(row.time,isV3?'13:30:00':'13:00:00');assert.equal(row.duration_minutes,60);assert.match(row.note,/ADORE_BOOKING_EXTRA_V1/);assert.match(row.note,/Fixture Chat/);assert.match(row.note,/"deposit":"yes"/);
  const card=page.locator('.booking-card').filter({hasText:'Fixture New'});
  if(isV3)assert.equal(await card.locator('.sh-daily-tag').count(),0,'half-hour regular booking mislabeled special');
  await card.locator('.toggle-detail').click();
  await card.locator('.manage-btn').click();
  await waitFor(page,'#editOverlay','visible');
  await waitFor(page,'#editTime','enabled');
  await page.waitForFunction(()=>!document.querySelector('#saveEdit').disabled && document.querySelector('#ownerEditChatName').value==='Fixture Chat');
  if(isV3){
    assert.equal(await page.locator('#editTime option').count(),19);
    await page.locator('#editTime').selectOption('14:00:00');
  }
  await page.locator('#editName').fill('Fixture Edited');
  await page.locator('#saveEdit').click();
  await waitFor(page,'#list','Fixture Edited');
  assert.ok(fixture.bookings.some(r=>r.name==='Fixture Edited'&&r.note.includes('Fixture Chat')));
  await page.locator('#shDisclosure summary').click();
  await page.locator('#shOpenSpecial').click();
  await waitFor(page,'#shSpecialTime','enabled');
  await page.locator('#shSpecialTime').selectOption('10:30:00');
  await page.locator('#shSpecialName').fill('Fixture Special');
  await page.locator('#shSpecialGender').selectOption('female');
  await page.locator('#shSpecialService').selectOption('ตัดผมหญิง');
  await page.locator('#shSpecialSave').click();
  await page.locator('#toast[data-kind="success"].show').waitFor();
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('บันทึกคิวพิเศษสำเร็จแล้ว'));
  assert.match(await page.locator('#toast').textContent(),/Fixture Special/);
  await waitFor(page,'#list','Fixture Special');
  assert.ok(fixture.bookings.some(r=>r.name==='Fixture Special'&&r.is_special));
  await page.locator('#manageClosedDaysBtn').click();
  await page.locator('#toggleClosureBtn').click();
  await waitFor(page,'#confirmOverlay','visible');
  await page.locator('#confirmOk').click();
  await page.waitForFunction(()=>document.querySelector('#bookingSubmitBtn').disabled&&document.querySelector('#closureStatus').textContent.includes('ปิดร้านทั้งวัน'));
  assert.ok(fixture.closed.some(r=>r.date===fixture.date));assert.equal(fixture.bookings.length,3);
  await page.locator('#toggleClosureBtn').click();
  await waitFor(page,'#confirmOverlay','visible');
  await page.locator('#confirmOk').click();
  await page.waitForFunction(()=>!document.querySelector('#bookingSubmitBtn').disabled);
  await page.locator('#closeClosure').click();
  const edited=page.locator('.booking-card').filter({hasText:'Fixture Edited'});
  if(!(await edited.locator('.manage-btn').isVisible()))await edited.locator('.toggle-detail').click();
  await edited.locator('.manage-btn').click();
  await page.locator('#deleteEdit').click();
  await waitFor(page,'#confirmOverlay','visible');
  await page.locator('#confirmOk').click();
  await page.waitForFunction(()=>![...document.querySelectorAll('.booking-card')].some(e=>e.textContent.includes('Fixture Edited')));
  assert.equal(fixture.bookings.length,2);
  await page.locator('#logoutBtn').click();
  await waitFor(page,'#loginOverlay','visible');
  assert.equal((await page.request.get(new URL('/bookings',page.url()).href)).status(),401);
}
async function pinAndAPI(cwd,atomic){
  const app=await startApp(cwd,true,atomic);
  try{
    assert.equal((await json(app.url,'/bookings')).status,401);
    assert.equal((await json(app.url,'/owner/availability?date='+app.fixture.date)).status,401);
    for(const route of ['/book.html','/queue.html','/line/webhook','/api/public/slots']){
      assert.equal((await fetch(app.url+route)).status,410,route);
    }
    const login=await json(app.url,'/owner/login',{method:'POST',body:JSON.stringify({password:PIN})});
    assert.equal(login.status,200);assert.match(login.cookie,/HttpOnly/);assert.match(login.cookie,/SameSite=Strict/);
    const headers={Cookie:login.cookie.split(';')[0]};
    const availability=await json(app.url,'/owner/availability?date='+app.fixture.date,{headers});
    assert.equal(availability.status,200);assert.equal(availability.body.bookings.length,1);
    assert.equal(availability.body.pending.length,1);assert.equal('phone' in availability.body.pending[0],false);
    assert.equal((await json(app.url,'/owner/availability?date=invalid',{headers})).status,400);
    const conflict=await json(app.url,'/owner/special-bookings/direct',{method:'POST',headers,body:JSON.stringify({date:app.fixture.date,time:'17:30:00',stylist:'Bank',gender:'male',name:'Fixture conflict',service:'ตัดผมชาย',duration_minutes:60})});
    assert.equal(conflict.status,409);assert.equal(conflict.body.code,'BOOKING_CONFLICT');
    const special=await json(app.url,'/owner/special-bookings/direct',{method:'POST',headers,body:JSON.stringify({date:app.fixture.date,time:'09:00:00',stylist:'Bank',gender:'male',name:'Fixture direct',service:'ตัดผมชาย',duration_minutes:60})});
    assert.equal(special.status,201);assert.equal(special.body.is_special,true);
    assert.equal(app.fixture.requests.some(r=>r.path.endsWith('/rpc/adore_direct_special_v1')),atomic);
    assert.equal(app.fixture.requests.some(r=>r.path.endsWith('/bookings')&&r.method==='POST'),!atomic);
    for(let i=0;i<5;i++)assert.equal((await json(app.url,'/owner/login',{method:'POST',body:JSON.stringify({password:'0000'})})).status,401);
    const blocked=await json(app.url,'/owner/login',{method:'POST',body:JSON.stringify({password:PIN})});
    assert.equal(blocked.status,429);assert.ok(Number(blocked.retry)>0);
    console.log('PASS actual Express authentication, retired routes, availability and conflict rejection');
  }finally{await app.stop();}
}
async function healthAndProxy(cwd, trusted) {
  const app=await startApp(cwd,true,false,trusted);
  try {
    const before=app.fixture.requests.length;
    const health=await fetch(app.url+'/health');
    assert.equal(health.status,200);
    assert.deepEqual(await health.json(),{status:'ok'});
    assert.equal(health.headers.get('cache-control'),'no-store');
    assert.equal(health.headers.get('set-cookie'),null);
    assert.equal(app.fixture.requests.length,before,'Health must not touch DB');
    // These are fixture-only forwarded values. Compare pseudonymous RPC keys.
    const login=async forwarded=>json(app.url,'/owner/login',{method:'POST',headers:{'X-Forwarded-For':forwarded},body:JSON.stringify({password:PIN})});
    assert.equal((await login('198.51.100.9, 203.0.113.7')).status,200);
    assert.equal((await login('198.51.100.10, 203.0.113.7')).status,200);
    assert.equal((await login('198.51.100.10, 203.0.113.8')).status,200);
    const keys=app.fixture.requests.filter(r=>r.pinClient).map(r=>r.pinClient);
    assert.equal(keys.length,3);
    assert.equal(keys[0],keys[1],'Untrusted left-hand header must not change identity');
    if(trusted)assert.notEqual(keys[1],keys[2],'Verified peer passes nearest client address');
    else assert.equal(keys[1],keys[2],'Default ignores forwarded header');
    console.log('PASS health and proxy mode '+(trusted?'explicit allowlist':'disabled'));
  }finally{await app.stop();}
}
const candidate=resolve('.');
const baseline=process.env.ADORE_BASELINE;
assert.ok(baseline,'ADORE_BASELINE must point to isolated baseline checkout');
await mkdir('test-results',{recursive:true});
await healthAndProxy(candidate,'');
await healthAndProxy(candidate,'127.0.0.1,::1');
await pinAndAPI(candidate,false);
await pinAndAPI(candidate,true);
const browser=await chromium.launch({headless:true});
try{
  const managedApp=await startApp(candidate,true,true,'',true,true,true);
  try{
    for(const size of [{width:1280,height:900},{width:390,height:844}]){
      const context=await browser.newContext({viewport:size,timezoneId:'Asia/Bangkok',locale:'th-TH',reducedMotion:'reduce'});
      await context.route('**/*',route=>new URL(route.request().url()).origin===managedApp.url?route.continue():route.abort());
      const page=await context.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog',d=>d.accept());
      try{
        const response=await page.goto(managedApp.url);
        assert.match(response.headers()['content-security-policy'],/script-src 'self';/);
        assert.equal(response.headers()['x-frame-options'],'DENY');
        await page.locator('#pin').fill(PIN);
        await page.getByLabel('รหัสผ่านยืนยันอุปกรณ์').fill(PASSWORD);
        await page.locator('#loginBtn').click();
        await waitFor(page,'#loginOverlay','hidden');await settled(page);
        assert.equal(await page.locator('#ownerDevicesBtn').isVisible(),false);
        assert.equal(await page.locator('#ownerAuditBtn').isVisible(),false);
        await page.locator('#ownerSettingsBtn').click();
        await page.locator('#ownerSettingsDialog[open]').waitFor();
        await page.getByRole('button',{name:'ประวัติคิว',exact:true}).click();
        assert.equal(await page.locator('#ownerSettingsDialog').evaluate(el=>el.open),false);
        await page.locator('#ownerAuditDialog[open]').waitFor();
        await page.waitForFunction(()=>document.querySelectorAll('#ownerAuditList article').length===50);
        assert.match(await page.locator('#ownerAuditList').textContent(),/แก้ไขคิว/);
        await page.getByRole('button',{name:'เก่ากว่า',exact:true}).click();
        await page.waitForFunction(()=>document.querySelectorAll('#ownerAuditList article').length===1);
        await page.locator('#ownerAuditDialog').getByRole('button',{name:'ปิด',exact:true}).click();
        console.log('PASS owner audit UI paging '+size.width);
        await page.locator('#ownerSettingsBtn').click();
        await page.getByRole('button',{name:'อุปกรณ์',exact:true}).click();
        await page.locator('#ownerDevicesDialog[open]').waitFor();
        assert.match(await page.locator('#ownerDevicesDialog').textContent(),/อุปกรณ์นี้/);
        await page.getByRole('button',{name:'ออกจากระบบทุกอุปกรณ์',exact:true}).click();
        await waitFor(page,'#loginOverlay','visible');
        assert.equal((await page.request.get(managedApp.url+'/bookings')).status(),401);
        assert.deepEqual(errors,[]);
        console.log('PASS managed login, device panel and global logout '+size.width);
      }finally{await context.close();}
    }
  }finally{await managedApp.stop();}
  for(const size of [{width:1280,height:900},{width:390,height:844}]){
    const a=await startApp(baseline),b=await startApp(candidate,false,true);
    let pa,pb;
    try{
      pa=await openPage(browser,a,size);pb=await openPage(browser,b,size);
      const before=await layout(pa.page),after=await layout(pb.page);
      console.log('Layout comparison '+size.width,JSON.stringify({before,after}));
      for(const s of selectors){
        for(const key of ['x','y','width','height'])assert.ok(Math.abs(before[s][key]-after[s][key])<=2,'Layout mismatch '+size.width+' '+s+' '+key);
        for(const key of ['font','fontSize','color','background','borderRadius','display'])assert.equal(after[s][key],before[s][key],s+' '+key);
      }
      await pa.page.screenshot({path:'test-results/baseline-'+size.width+'.png',fullPage:true,animations:'disabled'});
      await pb.page.screenshot({path:'test-results/candidate-'+size.width+'.png',fullPage:true,animations:'disabled'});
      await exercise(pb.page,b.fixture);
      assert.deepEqual(pb.errors,[],'candidate browser runtime errors');
      console.log('PASS browser booking/edit/special/closure/delete/logout and layout '+size.width);
    }finally{await pa?.context.close();await pb?.context.close();await a.stop();await b.stop();}
  }
  for(const size of [{width:1280,height:900},{width:390,height:844}]){
    const app=await startApp(candidate,false,true,'',true,false,true,true);
    let page;
    try{
      page=await openPage(browser,app,size,true);
      await exercise(page.page,app.fixture);
      assert.deepEqual(page.errors,[]);
      assert.ok(app.fixture.requests.some(r=>r.path.endsWith('/rpc/adore_owner_command_v3')));
      assert.ok(app.fixture.requests.some(r=>r.path.endsWith('/rpc/adore_direct_special_v3')));
      assert.ok(app.fixture.requests.some(r=>r.path.endsWith('/rpc/adore_calendar_counts_v3')));
      assert.ok(!app.fixture.requests.some(r=>/\/(online_requests|booking_legacy|public_closed_days|adore_owner_command|adore_command|adore_direct_special_v1)$/.test(r.path)));
      console.log('PASS v3 managed browser full CRUD, special, closure, logout with retired dependencies rejected '+size.width);
    }finally{await page?.context.close();await app.stop();}
  }
  // Explicit enabled-policy UX: same form, gender remains mandatory, extra-hours controls removed.
  for(const size of [{width:390,height:844},{width:1280,height:900}]){
    const app=await startApp(candidate,false,true,'',true,false,true,true,true);
    let opened;
    try{
      opened=await openPage(browser,app,size,true);const page=opened.page;
      assert.equal(await page.locator('#shDisclosure').isVisible(),false);
      assert.equal(await page.locator('#manageClosedDaysBtn').isVisible(),true);
      await page.locator('#time').selectOption('13:30:00');
      await page.locator('#name').fill('Staff policy Bank');
      await page.locator('label[for="g-female"]').click();
      assert.equal(await page.locator('#time').inputValue(),'');
      assert.equal(await page.locator('#name').inputValue(),'Staff policy Bank');
      assert.equal(await page.locator('#time option[value="13:30:00"]').isDisabled(),true);
      await page.locator('#time').selectOption('13:00:00');
      await page.locator('#serviceChoice').selectOption('ตัดผมหญิง');
      await page.locator('#bookingSubmitBtn').click();
      await waitFor(page,'#list','Staff policy Bank');
      assert.equal(app.fixture.bookings.find(r=>r.name==='Staff policy Bank').duration_minutes,120);
      await page.locator('[data-tab="Sindy"]').click();
      await page.locator('#time').selectOption('13:00:00');
      await page.locator('#name').fill('Sindy original');
      await page.locator('label[for="g-female"]').click();
      await page.locator('#serviceChoice').selectOption('other');
      await page.locator('#service').fill('ทำสี');
      await page.locator('#bookingSubmitBtn').click();
      await waitFor(page,'#list','Sindy original');
      await page.locator('#time').selectOption('13:30:00');
      await page.locator('#name').fill('Sindy overlap');
      await page.locator('label[for="g-male"]').click();
      await page.locator('#serviceChoice').selectOption('other');
      await page.locator('#service').fill('บำรุงผม');
      page.once('dialog',d=>d.dismiss());
      await page.locator('#bookingSubmitBtn').click();
      await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('ยังไม่ได้บันทึกคิว'));
      assert.ok(!app.fixture.bookings.some(r=>r.name==='Sindy overlap'));
      page.once('dialog',d=>d.accept());
      await page.locator('#bookingSubmitBtn').click();
      await waitFor(page,'#list','Sindy overlap');
      assert.ok(app.fixture.bookings.find(r=>r.name==='Sindy overlap').sindy_overlap_confirmed);
      assert.deepEqual(opened.errors,[]);
      console.log('PASS enabled staff policy duration, preserve draft, Sindy confirmation, hidden special-hours controls '+size.width);
    }finally{await opened?.context.close();await app.stop();}
  }
  for(const size of [{width:390,height:844},{width:1280,height:900}]){
    const app=await startApp(candidate,false,true,'',true,false,true,true,true,true);let first,second;
    try{
      first=await openPage(browser,app,size,true);const page=first.page;
      await page.locator('#time').selectOption('13:00:00');
      assert.equal(await page.locator('[data-tab="Assist"]').isVisible(),false);
      assert.equal(await page.locator('#countAssist').isVisible(),false);
      assert.equal(await page.locator('#serviceChoice').isVisible(),false);
      await page.locator('label[for="g-female"]').click();
      assert.equal(await page.locator('#serviceChoiceAuto').textContent(),'ตัดผมหญิง');
      await page.locator('#name').fill('Auto Bank');
      await page.locator('#bookingSubmitBtn').click();
      await waitFor(page,'#list','Auto Bank');
      assert.equal(app.fixture.bookings.find(r=>r.name==='Auto Bank').service,'ตัดผมหญิง');
      await page.locator('[data-tab="Sindy"]').click();
      const choices=await page.locator('#serviceChoice option').allTextContents();
      assert.deepEqual(choices,['เลือกบริการ','ทำสีผม','ฟอกสีผม','ดัดผม','ยืดผม','บำรุงผม','แก้ไขสีผม','อื่น ๆ (ระบุ)']);
      await page.locator('#serviceChoice').selectOption('other');assert.equal(await page.locator('#service').isVisible(),true);
      await page.locator('#serviceChoice').selectOption('ฟอกสีผม');assert.equal(await page.locator('#service').isVisible(),false);
      await page.locator('#ownerSettingsBtn').click();
      await page.locator('#ownerAssistState').check();await page.locator('#ownerAssistState:not(:disabled)').waitFor();
      await page.locator('#ownerSettingsClose').click();
      assert.equal(await page.locator('[data-tab="Assist"]').isVisible(),true);
      second=await openPage(browser,app,size,true);
      assert.equal(await second.page.locator('[data-tab="Assist"]').isVisible(),true);
      await second.page.locator('[data-tab="Assist"]').click();await second.page.locator('#name').fill('Unfinished Assist draft');
      await page.locator('#ownerSettingsBtn').click();await page.locator('#ownerAssistState').uncheck();await page.locator('#ownerAssistState:not(:disabled)').waitFor();await page.locator('#ownerSettingsClose').click();
      assert.equal(await page.locator('[data-tab="Assist"]').isVisible(),false);
      await second.page.waitForFunction(()=>document.querySelector('[data-tab="Assist"]').hidden,{},{timeout:25000});
      assert.equal(await second.page.locator('#name').inputValue(),'Unfinished Assist draft');
      await second.page.locator('label[for="g-male"]').click();
      await second.page.locator('#bookingSubmitBtn').click();
      await second.page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('กรุณาเลือกช่างอีกครั้ง'));
      assert.ok(!app.fixture.bookings.some(r=>r.name==='Unfinished Assist draft'));
      await second.page.reload();await waitFor(second.page,'#time','enabled');
      assert.equal(await second.page.locator('[data-tab="Assist"]').isVisible(),false);
      await page.locator('#ownerSettingsBtn').click();await page.locator('#ownerOutsideHoursBtn').click();
      await page.locator('#shSpecialStylist').selectOption('Bank');await page.locator('#shSpecialGender').selectOption('male');
      assert.equal(await page.locator('#shSpecialAutoService').textContent(),'ตัดผมชาย');
      assert.equal(await page.locator('#shSpecialService').isVisible(),false);
      await page.locator('#shSpecialStylist').selectOption('Sindy');assert.equal(await page.locator('#shSpecialService').isVisible(),true);
      assert.equal(await page.locator('#shSpecialStylist option[value="Assist"]').count(),0);
      assert.deepEqual(first.errors,[]);assert.deepEqual(second.errors,[]);
      console.log('PASS staff options: auto Bank, Sindy services, Assist settings cross-device, outside-hours '+size.width);
    }finally{await second?.context.close();await first?.context.close();await app.stop();}
  }
}finally{await browser.close();}
