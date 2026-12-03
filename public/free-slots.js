(() => {
'use strict';
if(!window.adoreStaffOptions?.enabled)return;
const $=id=>document.getElementById(id);
const anchor=$('manageClosedDaysBtn');
if(!anchor||!bookingForm)return;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=el('button','ค้นหาคิวว่าง');
button.type='button';button.id='freeSlotsOpen';button.className='ghost calendar-manage-btn free-slots-open';button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls','freeSlotsDialog');
anchor.after(button);anchor.parentElement.classList.add('free-slots-actions');
const dialog=el('dialog');dialog.id='freeSlotsDialog';dialog.setAttribute('aria-labelledby','freeSlotsTitle');
dialog.innerHTML='<div class="fs-header"><div><h2 id="freeSlotsTitle">ค้นหาคิวว่าง</h2><p>เลือกเวลาที่ต้องการเพื่อไปยังหน้าจองคิว</p></div><button type="button" id="fsClose" class="ghost" aria-label="ปิด">×</button></div><div class="fs-scroll"><div class="fs-filters"><div class="fs-group"><span id="fsStaffLabel" class="fs-label">ช่าง</span><div id="fsStaff" class="fs-segments" role="group" aria-labelledby="fsStaffLabel"></div></div><div id="fsGenderRow" class="fs-group"><span id="fsGenderLabel" class="fs-label">บริการ Bank</span><div id="fsGender" class="fs-segments" role="group" aria-labelledby="fsGenderLabel"></div></div><div class="fs-group"><label class="fs-label" for="fsStart">ค้นหาตั้งแต่</label><input id="fsStart" type="date" required></div><div class="fs-group"><span id="fsDaysLabel" class="fs-label">ช่วงค้นหา</span><div id="fsDays" class="fs-segments" role="group" aria-labelledby="fsDaysLabel"></div></div></div><p id="fsStatus" role="status" aria-live="polite"></p><div id="fsResults"></div><button type="button" id="fsMore" class="ghost" hidden>แสดงวันถัดไป</button><button type="button" id="fsRetry" class="ghost" hidden>ลองค้นหาใหม่</button></div>';
document.body.append(dialog);
let staff='Bank',gender='male',days=7,rows=[],visible=5,serial=0,controller=null,applying=false;
const scroll=dialog.querySelector('.fs-scroll'),status=$('fsStatus'),results=$('fsResults'),start=$('fsStart'),more=$('fsMore'),retry=$('fsRetry'),close=$('fsClose');
const today=()=>getTodayTH();
function plus(date,n){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
const duration=()=>staff==='Bank'&&gender==='female'?120:60;
function makeSegments(id,items,value,change){
 const group=$(id);group.replaceChildren();
 for(const [v,label] of items){
  const b=el('button',label);b.type='button';b.dataset.value=String(v);
  b.setAttribute('aria-pressed',String(v===value));b.disabled=applying;
  b.onclick=()=>{if(applying||v===value)return;change(v);renderFilters();void search();};group.append(b);
 }
}
function renderFilters(){
 const active=window.adoreStaffOptions.assistActive();
 if(staff==='Assist'&&!active)staff='Bank';
 makeSegments('fsStaff',[['Bank','Bank'],['Sindy','Sindy'],...(active?[['Assist','Assist']]:[])],staff,v=>staff=v);
 $('fsGenderRow').hidden=staff!=='Bank';
 makeSegments('fsGender',[['male','ชาย · 60 นาที'],['female','หญิง · 120 นาที']],gender,v=>gender=v);
 makeSegments('fsDays',[[7,'7 วัน'],[14,'14 วัน'],[30,'30 วัน']],days,v=>days=v);
 start.disabled=applying;close.disabled=applying;
}
function setBusy(value){applying=value;renderFilters();results.querySelectorAll('button').forEach(b=>b.disabled=value);more.disabled=value;retry.disabled=value;}
function resetResults(){rows=[];visible=5;results.replaceChildren();results.removeAttribute('aria-busy');more.hidden=true;retry.hidden=true;}
function renderResults(){
 results.replaceChildren();
 rows.slice(0,visible).forEach(day=>{
  const group=el('section');group.className='fs-day';
  const h=el('h3',new Date(day.date+'T12:00:00+07:00').toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok',weekday:'long',day:'numeric',month:'short',year:'numeric'}));group.append(h);
  const times=el('div');times.className='fs-times';
  for(const time of day.times){const b=el('button',time.slice(0,5));b.type='button';b.dataset.date=day.date;b.dataset.time=time;b.setAttribute('aria-label',h.textContent+' เวลา '+time.slice(0,5));b.onclick=()=>void choose(day.date,time);times.append(b);}
  group.append(times);results.append(group);
 });
 more.hidden=rows.length<=visible;
}
function query(date=start.value,span=days){return new URLSearchParams({staff,...(staff==='Bank'?{gender}:{}),start:date,days:String(span)});}
async function fetchSlots(params,signal){
 const res=await ownerFetch('/owner/free-slots?'+params.toString(),{cache:'no-store',signal});
 const data=await res.json().catch(()=>null);
 if(!res.ok)throw Error(typeof data?.error==='string'?data.error:'ค้นหาคิวว่างไม่สำเร็จ กรุณาลองใหม่');
 if(!data||!Array.isArray(data.days)||data.staff!==params.get('staff')||data.start!==params.get('start')||
   data.duration!==(params.get('staff')==='Bank'&&params.get('gender')==='female'?120:60)||
   data.days.some(d=>!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!Array.isArray(d.times)||d.times.some(t=>!/^\d{2}:\d{2}:00$/.test(t))))throw Error('ข้อมูลคิวไม่สมบูรณ์ กรุณาลองใหม่');
 return data;
}
async function search(){
 if(!dialog.open||applying)return;
 const id=++serial;controller?.abort();controller=new AbortController();
 resetResults();status.textContent='กำลังค้นหาคิวว่าง…';results.setAttribute('aria-busy','true');
 start.min=today();start.max=plus(today(),365);
 if(!start.value||!start.checkValidity()){status.textContent='กรุณาเลือกวันที่ตั้งแต่วันนี้เป็นต้นไป';results.removeAttribute('aria-busy');return;}
 try{
  const data=await fetchSlots(query(),controller.signal);
  if(id!==serial||!dialog.open)return;
  rows=data.days;
  status.textContent=rows.length?'พบวันว่าง '+rows.length+' วัน · คิวละ '+duration()+' นาที':'ไม่พบคิวว่างในช่วงนี้ ลองขยายช่วงค้นหาหรือเปลี่ยนวันที่';
  renderResults();
 }catch(e){if(id!==serial||e.name==='AbortError'||!dialog.open)return;status.textContent=e.message||'ค้นหาไม่สำเร็จ';retry.hidden=false;}
 finally{if(id===serial)results.removeAttribute('aria-busy');}
}
function hasDraft(){
 return ['name','phone','note','ownerChatName','service','depositAmount'].some(id=>Boolean($(id)?.value?.trim()))||$('depositStatus')?.value==='paid'||Boolean($('depositSlip')?.files?.length);
}
async function choose(date,time){
 if(applying||!dialog.open)return;
 const targetStaff=staff,targetGender=gender;
 const oldGender=document.querySelector('[name=gender]:checked')?.value;
 if((selectedStylist!==targetStaff||(targetStaff==='Bank'&&oldGender&&oldGender!==targetGender))&&hasDraft()&&!window.confirm('เปลี่ยนช่างหรือบริการของคิวที่กำลังกรอกหรือไม่? ข้อมูลชื่อ เบอร์โทร ชื่อแชต และหมายเหตุจะยังอยู่ แต่ข้อมูลบริการหรือมัดจำอาจเปลี่ยนตามช่าง'))return;
 const id=++serial;controller?.abort();controller=new AbortController();
 setBusy(true);status.textContent='กำลังตรวจสอบเวลาที่เลือกอีกครั้ง…';
 let applied=false,ready=false;
 const listener=e=>{if(e.detail?.date===date)ready=true;};
 try{
  const data=await fetchSlots(query(date,7),controller.signal);
  if(id!==serial||!dialog.open)return;
  if(!data.days.some(d=>d.date===date&&d.times.includes(time)))throw Error('เวลานี้ไม่ว่างแล้ว กรุณาเลือกเวลาอื่น');
  const tab=document.querySelector('.tab[data-tab="'+targetStaff+'"]');
  if(!tab||tab.hidden)throw Error('ช่างนี้ไม่เปิดรับคิวแล้ว');
  await loadClosedDays();
  if(id!==serial||!dialog.open)return;
  if(closedDays.has(date))throw Error('ร้านปิดในวันที่เลือก');
  applied=true;
  selectedDate=date;const [y,m]=date.split('-').map(Number);viewYear=y;viewMonth=m-1;
  renderCalendar();renderCalendarStats();tab.click();
  if(targetStaff==='Bank'){
   const radio=document.querySelector('[name=gender][value="'+targetGender+'"]');
   if(!radio)throw Error('ไม่สามารถเลือกบริการได้');
   timeSelect.value='';radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));
  }
  document.addEventListener('adore:timeline-ready',listener);
  await loadBookings();
  if(id!==serial||!dialog.open)return;
  const option=[...timeSelect.options].find(o=>o.value.slice(0,5)===time.slice(0,5)&&!o.disabled);
  if(!ready||selectedDate!==date||selectedStylist!==targetStaff||!option||closedDays.has(date)||timeSelect.disabled)throw Error('ไม่สามารถยืนยันเวลานี้ได้ กรุณาค้นหาใหม่');
  timeSelect.value=option.value;timeSelect.dispatchEvent(new Event('change',{bubbles:true}));
  dialog.close();bookingForm.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  showToast('เลือกคิว '+time.slice(0,5)+' แล้ว กรุณากรอกข้อมูลและกดจองคิว','success');
 }catch(e){
  if(id!==serial||!dialog.open)return;
  if(applied){timeSelect.value='';renderBookingAvailability();bookingSubmitBtn.disabled=true;}
  resetResults();status.textContent=e.message||'ตรวจสอบเวลาที่เลือกไม่สำเร็จ';retry.hidden=false;
 }finally{
  document.removeEventListener('adore:timeline-ready',listener);
  if(id===serial)setBusy(false);
 }
}
button.onclick=()=>{
 if(dialog.open||!loginOverlay.classList.contains('hidden'))return;
 staff=selectedStylist==='Assist'&&!window.adoreStaffOptions.assistActive()?'Bank':selectedStylist;
 gender=document.querySelector('[name=gender]:checked')?.value==='female'?'female':'male';
 days=7;start.min=today();start.max=plus(today(),365);start.value=selectedDate>=start.min&&selectedDate<=start.max?selectedDate:start.min;
 applying=false;renderFilters();scroll.scrollTop=0;dialog.showModal();void search();
};
start.addEventListener('change',()=>void search());
more.onclick=()=>{visible+=5;renderResults();};
retry.onclick=()=>void search();
close.onclick=()=>{if(!applying)dialog.close();};
dialog.addEventListener('cancel',e=>{if(applying)e.preventDefault();});
dialog.addEventListener('click',e=>{if(e.target===dialog&&!applying){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
dialog.addEventListener('close',()=>{if(dialog.open)return;serial++;controller?.abort();controller=null;applying=false;resetResults();status.textContent='';});
document.addEventListener('adore:login-required',()=>{if(dialog.open)dialog.close();});
document.addEventListener('adore:staff-settings',()=>{if(dialog.open&&!applying&&staff==='Assist'&&!window.adoreStaffOptions.assistActive()){staff='Bank';renderFilters();void search();}else if(dialog.open&&!applying)renderFilters();});
})();
