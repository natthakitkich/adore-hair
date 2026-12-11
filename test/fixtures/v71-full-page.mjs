// Render the actual owner HTML and load ALL production booking scripts in their real order.
import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const boot=`<script>
window.__v71Errors=[];window.addEventListener('error',e=>window.__v71Errors.push(e.message));
window.__v71Requests=[];
window.__v73Requests=[];window.__v73Mode='normal';window.__depositRows=[];window.__hoursDelay=0;window.__rules=[];window.__availabilityError=false;window.__rulesError=false;window.__shopClosed=false;window.__availabilityDelay=0;
window.fetch=async(input,options={})=>{
 const u=new URL(typeof input==='string'?input:input.url,location.href);
 const method=options.method||'GET';
 if(options.body)window.__v71Requests.push({path:u.pathname,method,body:JSON.parse(options.body)});
 let data={};
 if(u.pathname==='/owner/free-slots'){
  const staff=u.searchParams.get('staff'),gender=u.searchParams.get('gender'),start=u.searchParams.get('start'),days=Number(u.searchParams.get('days'));
  window.__v73Requests.push({staff,gender,start,days});
  if(window.__v73Mode==='error')return new Response(JSON.stringify({error:'ทดสอบการโหลดผิดพลาด'}),{status:503});
  const range=Array.from({length:days},(_,i)=>{const date=new Date(start+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+i);return {date:date.toISOString().slice(0,10),times:['14:00:00','16:00:00']};});
  data={staff,gender,start,end:range.at(-1).date,duration:staff==='Bank'&&gender==='female'?120:60,days:window.__v73Mode==='empty'?[]:range};
 }
 else if(u.pathname==='/owner/customer-history')data={count:1,services:[],bookings:[{date:'2026-12-01',time:'13:00',stylist:'Bank',name:'History Fixture',service:'ตัดผมชาย'}]};
 else if(u.pathname==='/owner/availability'){if(window.__availabilityDelay)await new Promise(r=>setTimeout(r,window.__availabilityDelay));if(window.__availabilityError)return new Response('{}',{status:503});data={bookings:window.__depositRows.filter(b=>b.date===u.searchParams.get('date')),pending:[],staff_settings:{assist_active:false}};}
 else if(u.pathname==='/owner/special-hours'){if(window.__hoursDelay)await new Promise(resolve=>setTimeout(resolve,window.__hoursDelay));if(window.__rulesError)return new Response('{}',{status:503});data={shop_closed:window.__shopClosed,rules:window.__rules};}
 else if(u.pathname==='/closed-days'||u.pathname==='/owner/requests'||u.pathname==='/owner/special-hours')data=[];
 return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
};
</script>`;
const checks=`<pre id="v71-result">PENDING</pre><script>
(async()=>{
 const $=id=>document.getElementById(id),check=(x,m)=>{if(!x)throw Error(m);};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const dark=matchMedia('(prefers-color-scheme: dark)').matches;
 const primary=dark?'rgb(238, 245, 252)':'rgb(20, 36, 58)';
 const secondary=dark?'rgb(187, 205, 221)':'rgb(90, 110, 134)';
 const color=(el)=>getComputedStyle(el).color;
 function checkDepositColors(panel){
  check(color(panel.querySelector('legend'))===primary,'deposit heading contrast '+color(panel.querySelector('legend')));
  for(const label of panel.querySelectorAll('label'))check(color(label)===primary,'deposit label contrast '+label.textContent+' '+color(label));
  for(const hint of panel.querySelectorAll('small'))check(color(hint)===secondary,'deposit hint contrast '+hint.textContent+' '+color(hint));
  for(const input of panel.querySelectorAll('input'))check(color(input)===primary,'deposit input contrast '+input.id+' '+color(input));
 }

 try{
  await wait(200);
  check(!window.__v71Errors.length,'script errors: '+window.__v71Errors.join('; '));
  const layout=document.querySelector('.queue-layout'),sidebar=document.querySelector('.queue-sidebar'),workspace=document.querySelector('.queue-workspace');
  check(layout&&sidebar&&workspace,'responsive layout groups');
  const wide=innerWidth>=1000;
  check(getComputedStyle(layout).display==='flex'&&getComputedStyle(layout).flexDirection==='column','vertical layout on all viewports');
  const left=sidebar.getBoundingClientRect(),right=workspace.getBoundingClientRect();
  check(right.top>=left.bottom-1&&Math.abs(right.left-left.left)<2,'calendar and summary above form and list');
  if(wide)check(document.querySelector('.wrap').getBoundingClientRect().width<=981,'centered desktop content width');
  check(document.documentElement.scrollWidth<=innerWidth+1,'no horizontal page overflow');
  check(getComputedStyle(document.body).fontFamily.startsWith('Inter')||getComputedStyle(document.body).fontFamily.startsWith('"Inter"'),'original font stack');
  check($('g-male').nextElementSibling.textContent.includes('👨')&&$('g-female').nextElementSibling.textContent.includes('👩'),'gender emoji preserved');
  check($('ownerSettingsBtn').querySelector('svg')&&$('logoutBtn').querySelector('svg')&&$('logoutBtn').getAttribute('aria-label')==='ออกจากระบบ','header icon controls');
  check($('ownerSettingsBtn').getBoundingClientRect().width>=44&&$('logoutBtn').getBoundingClientRect().height>=44,'touch sized header');
  const dateLine=$('queuePageDate').parentElement;
  check(dateLine.classList.contains('booking-selected-date')&&dateLine.closest('.queue-form-panel')&&dateLine.previousElementSibling.classList.contains('tabs')&&dateLine.nextElementSibling===$('bookingForm')&&!document.querySelector('.queue-page-heading'),'date line between stylist tabs and booking form');
  const checkSelectedDate=()=>{
    const [y,m,d]=selectedDate.split('-').map(Number);
    const expected=new Date(y,m-1,d,12).toLocaleDateString('th-TH',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    check($('queuePageDate').textContent===expected&&$('queuePageTitle').textContent===(selectedDate===getTodayTH()?'คิววันนี้':'คิววันที่เลือก'),'real selected date heading');
    const a=$('queuePageTitle').getBoundingClientRect(),b=$('queuePageDate').getBoundingClientRect(),c=dateLine.getBoundingClientRect();
    check(Math.abs(a.top-b.top)<2&&b.right<=c.right+1&&getComputedStyle(dateLine).whiteSpace==='nowrap','compact single-line selected date fits');
    check(parseFloat(getComputedStyle(dateLine).fontSize)<=13,'selected date same size or smaller than field labels');
  };
  checkSelectedDate();
  check(getComputedStyle(document.querySelector('.queue-calendar-panel')).boxShadow==='none','flat calendar');
  check($('countAssist').closest('.box').hidden&&getComputedStyle($('countAssist').closest('.box')).display==='none','Assist remains disabled');
  const colorScheme=getComputedStyle(document.body).backgroundImage;
  check(colorScheme.includes(dark?'rgb(32, 58, 85)':'rgb(216, 233, 253)'),'reference palette');
  const checkFieldOrder=()=>{const fields=[...$('bookingForm').children];const keys=['time','g-male','name','phone'];const order=keys.map(id=>fields.findIndex(el=>el.contains($(id))));check(order.every((n,i)=>n===i),'shared booking field order: '+order.join(','));};
  checkFieldOrder();
  const historyButton=$('phone').nextElementSibling,historyPanel=historyButton.nextElementSibling;
  check(historyButton.textContent==='ค้นหาประวัติ'&&historyButton.type==='button','history control remains under phone');
  const phoneRect=$('phone').getBoundingClientRect(),buttonRect=historyButton.getBoundingClientRect();
  check(buttonRect.top-phoneRect.bottom>=7.5&&buttonRect.height<phoneRect.height&&buttonRect.width<=phoneRect.width,'compact spaced history button');
  check(historyPanel.hidden,'history initially hidden');
  $('phone').value='0891234567';historyButton.click();await wait(80);
  check(!historyPanel.hidden&&historyPanel.textContent.includes('History Fixture')&&window.__v71Requests.some(r=>r.path==='/owner/customer-history'&&r.body.phone==='0891234567'),'history still searches');
  $('phone').value='';$('phone').dispatchEvent(new Event('input',{bubbles:true}));check(historyPanel.hidden,'history clears');
  const main=$('depositStatus').closest('fieldset'),edit=$('editDepositStatus').closest('fieldset'),special=$('specialDepositStatus').closest('fieldset');
  check(main.hidden&&getComputedStyle(main).display==='none','Bank invisible');
  check(!document.querySelector('input[name=ownerDeposit],input[name=ownerEditDeposit],input[name=ownerSpecialDeposit]'),'legacy duplicate');
  check($('ownerChatName')&&$('ownerEditChatName')&&$('ownerSpecialChatName'),'chat fields retained');
  document.querySelector('.tab[data-tab=Sindy]').click();check(!main.hidden,'Sindy visible');checkFieldOrder();
  check(getComputedStyle($('serviceChoice')).borderTopLeftRadius===getComputedStyle($('time')).borderTopLeftRadius,'Sindy service capsule');
  check($('depositNo').getAttribute('aria-pressed')==='true','default no');
  check($('depositAmount').parentElement.hidden&&$('depositSlip').parentElement.hidden,'no amount or slip');
  const request=(path='/bookings',method='POST')=>ownerFetch(path,{method,body:JSON.stringify({stylist:selectedStylist,gender:'female',date:selectedDate,time:'13:00'})});
  await request();check(window.__v71Requests.at(-1).body.deposit.status==='none','no can save');
  $('depositYes').click();check(!$('depositAmount').parentElement.hidden&&!$('depositSlip').parentElement.hidden,'yes reveals both');
  checkDepositColors(main);
  $('depositAmount').value='300';await request();check(window.__v71Requests.at(-1).body.deposit.amount_satang===30000&&!window.__v71Requests.at(-1).body.deposit.slip_jpeg,'slip optional');
  document.querySelector('.tab[data-tab=Bank]').click();check(main.hidden,'Bank hidden after switch');checkFieldOrder();await request();check(!('deposit' in window.__v71Requests.at(-1).body),'Bank payload clean');
  const b={id:1,stylist:'Sindy',date:selectedDate,time:'13:00',name:'Synthetic',gender:'female',service:'ทำสีผม',note:'หมายเหตุเดิม\\n\\n[ADORE_BOOKING_EXTRA_V1]{"chat_name":"Chat Example","deposit":"yes"}[/ADORE_BOOKING_EXTRA_V1]',duration_minutes:60};
  openEditModal(b);await wait(50);check(!edit.hidden&&$('ownerEditChatName').value==='Chat Example'&&$('editNote').value==='หมายเหตุเดิม','legacy note and chat');
  $('editDepositYes').click();checkDepositColors(edit);
  $('closeEdit').click();await wait(10);openEditModal({...b,stylist:'Bank'});await wait(50);check(edit.hidden,'Bank edit hidden');$('closeEdit').click();
  $('shOpenSpecial').click();await wait(50);check(special.hidden,'Bank special hidden');$('shSpecialStylist').value='Sindy';$('shSpecialStylist').dispatchEvent(new Event('change',{bubbles:true}));check(!special.hidden&&$('specialDepositNo').getAttribute('aria-pressed')==='true','Sindy special no');$('specialDepositYes').click();check(!$('specialDepositSlip').parentElement.hidden,'special slip optional');checkDepositColors(special);
  $('shSpecialClose').click();
  await wait(30);
  const opener=$('freeSlotsOpen'),dialog=$('freeSlotsDialog');
  check(opener&&opener.parentElement===$('manageClosedDaysBtn').parentElement&&!dialog.open,'single calendar action, hidden dialog');
  const prior=window.__v71Requests.length;
  opener.click();await wait(60);
  check(dialog.open&&window.__v73Requests.length>0,'auto-search on open');
  check(!$('fsGenderRow').hidden&&!$('fsStaff').querySelector('[data-value=Assist]'),'Bank filters and suspended Assist');
  check($('fsResults').querySelectorAll('.fs-day').length===5&&!$('fsMore').hidden,'progressive result display');
  $('fsMore').click();check($('fsResults').querySelectorAll('.fs-day').length===7&&$('fsMore').hidden,'show further days');
  $('fsGender').querySelector('[data-value=female]').click();await wait(60);
  check(window.__v73Requests.at(-1).gender==='female'&&$('fsStatus').textContent.includes('120'),'female duration');
  $('fsStaff').querySelector('[data-value=Sindy]').click();await wait(60);
  check($('fsGenderRow').hidden&&window.__v73Requests.at(-1).staff==='Sindy'&&$('fsStatus').textContent.includes('60'),'Sindy without gender filter');
  $('fsDays').querySelector('[data-value="14"]').click();await wait(60);check(window.__v73Requests.at(-1).days===14,'14 day range');
  const rect=dialog.getBoundingClientRect();check(rect.width<=innerWidth+1&&rect.height<=innerHeight+1&&dialog.scrollWidth<=dialog.clientWidth+1,'dialog fits viewport');
  check(color(dialog.querySelector('h2'))===primary&&color($('fsStart'))===primary,'dialog theme');
  $('fsClose').click();await wait(30);check(!dialog.open&&window.__v71Requests.length===prior,'close is read only');
  opener.click();await wait(50);
  window.__v73Mode='error';$('fsDays').querySelector('[data-value="14"]').click();await wait(60);check(!$('fsRetry').hidden&&!$('fsResults').querySelector('button'),'error state does not show stale results');
  window.__v73Mode='empty';$('fsRetry').click();await wait(60);check($('fsStatus').textContent.includes('ไม่พบ')&&!$('fsResults').querySelector('button'),'empty result');
  window.__v73Mode='normal';$('fsDays').querySelector('[data-value="30"]').click();await wait(60);
  const next=new Date(getTodayTH()+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);const date=next.toISOString().slice(0,10);
  $('fsStart').value=date;$('fsStart').dispatchEvent(new Event('change'));await wait(60);
  $('fsGender').querySelector('[data-value=female]').click();await wait(60);
  $('name').value='Synthetic Draft';window.confirm=()=>false;
  const chosen=$('fsResults').querySelector('button[data-date="'+date+'"][data-time="16:00:00"]');
  const originalDate=selectedDate;
  // Explicitly switch gender before checking cancellation; existing form may have no gender yet.
  document.querySelector('[name=gender][value=male]').checked=true;
  chosen.click();await wait(50);check(dialog.open&&selectedDate===originalDate&&$('name').value==='Synthetic Draft','cancel preserves draft');
  window.confirm=()=>true;chosen.click();await wait(200);
  check(!dialog.open&&selectedDate===date&&selectedStylist==='Bank'&&document.querySelector('[name=gender][value=female]').checked&&$('time').value==='16:00:00','exact slot prefill');
  checkSelectedDate();
  check($('name').value==='Synthetic Draft'&&window.__v71Requests.length===prior,'prefill preserves name and never books');
  opener.click();await wait(60);window.__v73Mode='empty';$('fsResults').querySelector('button').click();await wait(80);
  check(dialog.open&&!$('fsRetry').hidden&&$('fsStatus').textContent.includes('ไม่ว่างแล้ว'),'stale result rejected');
  $('fsClose').click();await wait(20);
  // Real loadBookings wrapper loads booking cards first and special-hours second.
  const fixture=(id,stylist,time,deposit)=>({id,stylist,date:selectedDate,time,name:'Fixture '+id,gender:'female',service:'Test',duration_minutes:60,...(deposit?{deposit}:{})});
  window.__depositRows=[{...fixture(101,'Sindy','13:00:00',{status:'paid',amount_satang:50000,has_slip:true}),phone:'0891234567',note:'หมายเหตุทดสอบ'},fixture(102,'Sindy','14:00:00',{status:'none',amount_satang:0,has_slip:false}),fixture(103,'Sindy','15:00:00',{status:'pending',amount_satang:25000,has_slip:false}),fixture(104,'Sindy','16:00:00'),fixture(105,'Bank','17:00:00')];
  const card=id=>document.querySelector('.booking-card[data-id="'+id+'"]');
  const assertTag=(id,status,expected)=>{
    const tags=card(id)?.querySelectorAll('.deposit-tag');
    check(tags?.length===1,'deposit card '+id+' must contain exactly one tag');
    const tag=tags[0];
    check(tag.dataset.status===status&&tag.textContent===expected,'wrong deposit tag '+id+' '+tag.textContent);
    check(tag.parentElement===card(id).querySelector('.card-main-info')&&tag.previousElementSibling.classList.contains('card-sub')&&getComputedStyle(tag).display!=='none'&&tag.getBoundingClientRect().height>0,'deposit visible outside collapsed detail '+id);
    if(status==='paid')check(color(tag)===colorProbe(),'paid color');
  };
  function colorProbe(){const p=document.createElement('span');p.style.color='var(--sg-low-text)';document.body.append(p);const c=color(p);p.remove();return c;}
  const checkCards=()=>{
    assertTag(101,'paid','มัดจำแล้ว 500 บาท · มีสลิป');
    assertTag(102,'none','ไม่เก็บมัดจำ');
    assertTag(103,'pending','รอมัดจำ 250 บาท');
    assertTag(104,'unknown','ยังไม่บันทึกมัดจำ');
    check(card(105)&&!card(105).querySelector('.deposit-tag'),'Bank no tag');
  };
  window.__hoursDelay=100;
  const loading=loadBookings();await wait(30);checkCards();await loading;checkCards();
  const row=card(101),quick=row.querySelector('.phone-quick'),toggle=row.querySelector('.toggle-detail');
  check(row.querySelector('.card-gender').textContent.includes('👩'),'card gender emoji retained');
  check($('queueListTitle').textContent.endsWith(' · 5'),'actual list count');
  const listColumns=getComputedStyle($('list')).gridTemplateColumns.split(' ').length;
  check(listColumns===1,'single-column queue list on all viewports');
  check(row.querySelector('.card-name').textContent==='Fixture 101'&&row.querySelector('.card-main-info .card-sub').textContent==='Test','name and service separated');
  check(quick?.getAttribute('href')==='tel:0891234567'&&quick.getBoundingClientRect().width>=44,'direct phone action');
  check(!card(105).querySelector('.phone-quick'),'no invalid phone shortcut');
  check(getComputedStyle(row).boxShadow==='none'&&getComputedStyle(row.querySelector('.time-pill')).boxShadow==='none','flat card and time');
  check(row.scrollWidth<=row.clientWidth+1,'card fits width');
  check(getComputedStyle(row.querySelector('.card-detail')).display==='none'&&toggle.getAttribute('aria-expanded')==='false','collapsed detail');
  toggle.click();check(row.classList.contains('expanded')&&toggle.getAttribute('aria-expanded')==='true','expand card');
  check(row.querySelector('.phone-call').getAttribute('href')==='tel:0891234567'&&row.querySelector('.card-detail').textContent.includes('หมายเหตุทดสอบ')&&row.querySelector('.manage-btn'),'retained details and management');
  await loadBookings();checkCards();check(card(101).classList.contains('expanded'),'expanded retained on refresh');
  renderTable();checkCards();
  const timeline=[...document.querySelectorAll('.tl-toggle')].find(b=>b.textContent==='Timeline');
  timeline.click();check(document.querySelector('[data-booking-id="101"] .tl-book-tag')?.textContent.includes('500'),'timeline deposit retained');
  [...document.querySelectorAll('.tl-toggle')].find(b=>b.textContent==='รายการคิว').click();checkCards();
  window.__depositRows[0].deposit={status:'paid',amount_satang:75000,has_slip:false};await loadBookings();assertTag(101,'paid','มัดจำแล้ว 750 บาท');
  window.__depositRows=[];await loadBookings();check(!document.querySelector('.deposit-tag'),'old tags removed when no bookings');
  window.__hoursDelay=0;
  const time=$('time'),submit=$('bookingSubmitBtn');
  const selectedLabel=()=>time.selectedOptions[0]?.textContent;
  const cap=$('bankCapacity');
  const capRow=g=>cap.querySelector('[data-gender="'+g+'"]');
  const expectCap=(male,female)=>{check(!cap.hidden&&Number(capRow('male').dataset.count)===male&&Number(capRow('female').dataset.count)===female,'Bank capacity expected '+male+'/'+female+' got '+capRow('male').dataset.count+'/'+capRow('female').dataset.count);};
  const expectState=(state,label)=>{check(time.dataset.slotState===state,'slot state expected '+state+' got '+time.dataset.slotState);check(selectedLabel()===label&&time.value===''&&time.disabled&&submit.disabled,'disabled explicit label '+label+' got '+selectedLabel());};
  document.querySelector('.tab[data-tab=Bank]').click();
  $('g-male').checked=true;$('g-male').dispatchEvent(new Event('change',{bubbles:true}));
  window.__depositRows=Array.from({length:10},(_,i)=>({...fixture(200+i,'Bank',String(13+i).padStart(2,'0')+':00:00'),gender:'male',duration_minutes:60}));
  await loadBookings();expectState('full','คิวเต็มแล้ว');expectCap(0,0);
  check($('bookingTimeHint').textContent==='Bank คิวเต็มแล้ว','concise Bank full hint');
  document.querySelector('.tab[data-tab=Sindy]').click();check(time.dataset.slotState==='available'&&!time.disabled&&!!time.value&&!submit.disabled,'Sindy remains available');check(cap.hidden,'Bank summary hidden for Sindy');
  document.querySelector('.tab[data-tab=Bank]').click();expectState('full','คิวเต็มแล้ว');
  window.__depositRows.pop();await loadBookings();check(time.dataset.slotState==='available'&&time.value==='22:00:00'&&!submit.disabled,'free slot restored');expectCap(1,1);check(capRow('male').textContent.includes('คิวสุดท้าย'),'last male slot');
  // The existing policy allows a 22:00 start, even for the 120-minute service.
  // Restore that booking, then free a single internal one-hour gap instead.
  window.__depositRows.push({...fixture(209,'Bank','22:00:00'),gender:'male',duration_minutes:60});
  window.__depositRows=window.__depositRows.filter(b=>b.time!=='16:00:00');await loadBookings();expectCap(1,0);
  $('g-female').checked=true;$('g-female').dispatchEvent(new Event('change',{bubbles:true}));expectState('full','คิวเต็มแล้ว');expectCap(1,0);
  $('g-male').checked=true;$('g-male').dispatchEvent(new Event('change',{bubbles:true}));
  // Two adjacent one-hour appointments fit, but only one two-hour appointment.
  window.__depositRows=Array.from({length:8},(_,i)=>({...fixture(300+i,'Bank',String(15+i).padStart(2,'0')+':00:00'),gender:'male',duration_minutes:60}));await loadBookings();expectCap(2,1);check(capRow('female').textContent.includes('คิวสุดท้าย'),'last female slot');
  // Two isolated one-hour gaps do not form one two-hour appointment.
  window.__depositRows=Array.from({length:10},(_,i)=>i).filter(i=>i!==0&&i!==3).map(i=>({...fixture(400+i,'Bank',String(13+i).padStart(2,'0')+':00:00'),gender:'male',duration_minutes:60}));await loadBookings();expectCap(2,0);
  // Thirty-minute starts are not independent bookings. A free day is 10 or 5, not 19.
  window.__depositRows=[];await loadBookings();expectCap(10,5);
  window.__rules=[{kind:'closed',stylist:'Bank',start_min:780,end_min:900}];await loadBookings();expectCap(8,4);
  window.__depositRows=[];window.__rules=[{kind:'closed',stylist:'Bank',start_min:0,end_min:1440}];await loadBookings();expectState('staff-closed','ช่างปิดรับคิว');expectCap(0,0);
  window.__rules=[];window.__shopClosed=true;await loadBookings();expectState('closed','ร้านปิด');check(cap.hidden,'capacity hidden when shop closed');
  window.__shopClosed=false;window.__availabilityError=true;await loadBookings();expectState('error','โหลดเวลาไม่สำเร็จ');check(cap.hidden,'capacity hidden when availability error');
  window.__availabilityError=false;window.__availabilityDelay=80;const retryLoad=loadBookings();expectState('loading','กำลังตรวจสอบคิว…');check(cap.hidden,'capacity hidden while loading');await retryLoad;window.__availabilityDelay=0;
  check(time.dataset.slotState==='available'&&!!time.value&&!time.disabled,'recovered from failed request');
  window.__rulesError=true;await loadBookings();expectState('error','โหลดเวลาไม่สำเร็จ');
  window.__rulesError=false;await loadBookings();check(time.dataset.slotState==='available'&&!time.disabled,'recovered rules');expectCap(10,5);
  check(!window.__v71Errors.length,'runtime error: '+window.__v71Errors.join('; '));
  const themeResult=document.createElement('pre');themeResult.id='v72-theme';themeResult.textContent=dark?'dark':'light';$('v71-result').after(themeResult);$('v71-result').textContent='V71_FULL_PAGE_PASS';
 }catch(e){$('v71-result').textContent='V71_FULL_PAGE_FAIL: '+e.message;}
})();
</script>`;
const output=html.replace('<html lang="th">','<html lang="th" data-login-mode="pin" data-owner-schema-v3="true" data-staff-policy="true" data-staff-options="true" data-sindy-deposits="true">').replace('</head>','<link rel="stylesheet" href="special-hours.css"><link rel="stylesheet" href="booking-timeline.css"><link rel="stylesheet" href="sindy-deposit.css"><link rel="stylesheet" href="free-slots.css"></head>').replace('<script src="app.js"></script>',boot+'<script src="app.js"></script>').replace('</body>','<script src="online-owner.js"></script><script src="special-hours.js"></script><script src="booking-timeline.js"></script><script src="sindy-deposit.js"></script><script src="free-slots.js"></script><script>document.documentElement.dataset.deviceHistoryV8="true";</script><script src="customer-history-v8.js"></script><script>delete document.documentElement.dataset.deviceHistoryV8;</script>'+checks+'</body>');
writeFileSync('public/.v71-full-page-test.html',output);
