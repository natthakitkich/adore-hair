(() => {
'use strict';
const $=id=>document.getElementById(id);
const anchor=document.querySelector('.calendar-manage-row');
if(!anchor||!$('bookingForm'))return;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn,cls='ghost')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
const menu=button('',()=>{if(!loginOverlay.classList.contains('hidden')||dialog.open)return;dialog.showModal();void refresh();});menu.id='metaInboxOpen';menu.classList.add('calendar-manage-btn');menu.setAttribute('aria-haspopup','dialog');menu.setAttribute('aria-controls','metaInboxDialog');
const label=el('span','แชตจองคิว'),badge=el('span','','meta-inbox-badge');badge.hidden=true;
const inboxIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');inboxIcon.setAttribute('viewBox','0 0 24 24');inboxIcon.setAttribute('width','19');inboxIcon.setAttribute('height','19');inboxIcon.setAttribute('fill','none');inboxIcon.setAttribute('stroke','currentColor');inboxIcon.setAttribute('stroke-width','1.8');inboxIcon.setAttribute('aria-hidden','true');
const iconPath=document.createElementNS('http://www.w3.org/2000/svg','path');iconPath.setAttribute('d','M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.8-4.2A8.5 8.5 0 1 1 21 11.5Z M8 10h8 M8 14h5');inboxIcon.append(iconPath);menu.append(inboxIcon,label,badge);anchor.append(menu);
const dialog=el('dialog');dialog.id='metaInboxDialog';dialog.setAttribute('aria-labelledby','metaInboxTitle');
const heading=el('h2','แชตจองคิว');heading.id='metaInboxTitle';
const header=el('div',undefined,'meta-inbox-header'),x=button('×',()=>dialog.close());x.setAttribute('aria-label','ปิดหน้าต่าง');header.append(heading,x);
const body=el('div',undefined,'meta-inbox-body'),status=el('p','','meta-inbox-status');status.setAttribute('role','status');
const controls=el('div',undefined,'meta-inbox-actions'),list=el('div'),review=el('div');
body.append(status,controls,list,review,button('ปิด',()=>dialog.close()));dialog.append(header,body);document.body.append(dialog);
let busy=false,serial=0,statusBusy=false,lastSync=0,listCount=null,listScan=null,viewConnected=false,oauthPendingUntil=0,oauthChecking=false;
async function api(path,post=false,payload={}){const res=await ownerFetch('/owner/meta-inbox/'+path,{cache:'no-store',...(post?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})});const data=await res.json().catch(()=>null);if(!res.ok)throw Error(data?.error||'ทำรายการไม่สำเร็จ');return data;}
function error(e){status.textContent=e.message||'ทำรายการไม่สำเร็จ';}
function showCount(data){
 const n=Number(data.count);const known=data.connected&&data.count!==null&&data.count!==undefined&&Number.isFinite(n);
 badge.hidden=!known||n<=0;badge.textContent=n>99?'99+':String(n);
 label.textContent=data.connected?'แชตจองคิว':'เชื่อม Facebook / IG';
 menu.setAttribute('aria-label',known?'แชตจองคิว มี '+n+' รายการรอตรวจสอบ':label.textContent);
}
async function updateCount(sync=false){
 if(statusBusy||busy||oauthChecking||document.hidden||!loginOverlay.classList.contains('hidden'))return;
 statusBusy=true;try{let data=await api('status');showCount(data);
 if(sync&&data.configured&&data.connected&&Date.now()-lastSync>=60000){lastSync=Date.now();data=await api('sync',true);showCount(data);}
 if(dialog.open&&!busy&&!oauthChecking&&!review.children.length&&viewConnected!==Boolean(data.connected))await refresh();
 else if(dialog.open&&!busy&&!oauthChecking&&!review.children.length&&data.connected&&(listCount!==data.count||listScan!==data.last_scan))await scan(false);
 }catch{badge.hidden=true;}finally{statusBusy=false;}
}
const key=c=>({channel:c.channel,conversation_id:c.conversation_id,revision:c.revision});
async function finishOAuth(automatic=false){
 if(!oauthPendingUntil||oauthChecking||busy||!dialog.open||document.hidden||!loginOverlay.classList.contains('hidden'))return;
 if(Date.now()>=oauthPendingUntil){oauthPendingUntil=0;await refresh();status.textContent='คำขอเชื่อมต่อหมดอายุ กรุณาเริ่มใหม่';return;}
 oauthChecking=true;busy=true;const id=serial;
 try{
  const result=await api('finish',true);
  if(id!==serial||!dialog.open)return;
  if(result.connected){oauthPendingUntil=0;busy=false;await refresh();void updateCount(true);}
  else if(!result.pending){oauthPendingUntil=0;busy=false;await refresh();status.textContent='ยังไม่พบการอนุญาต กรุณาเริ่มเชื่อมต่อใหม่';}
  else if(!automatic)status.textContent='กรุณาทำรายการอนุญาตในแท็บ Meta ให้เสร็จ';
 }catch(e){if(id===serial&&dialog.open){oauthPendingUntil=0;busy=false;await refresh();error(e);}}
 finally{oauthChecking=false;busy=false;}
}
async function refresh(){
 const id=++serial;controls.replaceChildren();list.hidden=false;list.replaceChildren();review.replaceChildren();status.textContent='กำลังตรวจสอบการเชื่อมต่อ…';
 try{
 const data=await api('status');if(id!==serial||!dialog.open)return;
 showCount(data);viewConnected=Boolean(data.connected);
 if(!data.configured){status.textContent='เชื่อม Facebook / Instagram เพื่อคัดกรองข้อความจองคิวและจัดการร่วมกันทุกเครื่อง ขณะนี้ระบบพร้อมรับการเชื่อมต่อ แต่ยังรอการตั้งค่าและอนุญาตจาก Meta จึงยังดึงข้อความจริงไม่ได้';return;}
 if(!data.connected){
  status.textContent='เชื่อมต่อ Facebook และ Instagram เพื่อคัดกรองแชตจองคิว เจ้าของบัญชีอนุญาตเพียงครั้งเดียว แล้วทุกอุปกรณ์ที่เข้าสู่ระบบร้านจะเห็นรายการร่วมกัน';
  controls.append(button('เชื่อมต่อ Meta',async()=>{
   if(busy)return;busy=true;
   try{
    const {url}=await api('start',true);if(id!==serial||!dialog.open)return;
    const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='www.facebook.com')throw Error('ลิงก์เข้าสู่ระบบไม่ถูกต้อง');
    const link=el('a','เปิดหน้าล็อกอิน Meta');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';
    oauthPendingUntil=Date.now()+10*60*1000;
    controls.replaceChildren(link,button('ตรวจสอบการเชื่อมต่อ',()=>void finishOAuth(false)));
    status.textContent='เปิดหน้าล็อกอิน Meta เมื่ออนุญาตเสร็จให้กลับมายังหน้านี้ ระบบจะตรวจสอบเอง';

   }catch(e){error(e);}finally{busy=false;}
  }));
 }else{
  status.textContent='เชื่อมต่อ '+[data.page,data.instagram?'Instagram @'+data.instagram:'ยังไม่พบ Instagram ที่ผูกกับเพจ'].join(' · ');
  controls.append(button('คัดกรองข้อความ',()=>void scan(true)));const disconnect=el('details');disconnect.append(el('summary','จัดการการเชื่อมต่อ'));const pass=el('input');pass.type='password';pass.placeholder='รหัสผ่านเจ้าของร้าน';pass.autocomplete='off';disconnect.append(pass,button('ยกเลิกการเชื่อมต่อทุกเครื่อง',async()=>{if(!pass.value||!confirm('ยกเลิกการเชื่อมต่อ Meta และล้างแจ้งเตือนของร้านทุกเครื่อง?'))return;try{await api('disconnect',true,{owner_password:pass.value});pass.value='';await refresh();}catch(e){error(e);}}));controls.append(disconnect);await scan(false);
 }
 }catch(e){if(id===serial)error(e);}
}
async function scan(sync=false){
 if(busy||!dialog.open)return;busy=true;const id=++serial;list.hidden=false;list.replaceChildren();review.replaceChildren();status.textContent='กำลังค้นหาข้อความที่อาจเกี่ยวกับการจอง…';
 try{
 if(sync)await api('sync',true);const data=await api('candidates');if(id!==serial||!dialog.open)return;showCount({connected:true,count:data.candidates.length});listCount=data.candidates.length;listScan=data.last_scan;
 status.textContent='พบ '+data.candidates.length+' รายการที่ควรตรวจสอบ · '+data.limit;
 if(data.warnings.length)list.append(el('p',data.warnings.join(' · '),'meta-inbox-warning'));
 list.append(el('p','รายการเหล่านี้อาจเป็นคำถาม นัดที่ลงแล้ว หรือข้อความที่ยังค้าง ต้องตรวจสอบก่อนจอง','meta-inbox-hint'));
 for(const c of data.candidates){
  const row=el('article',undefined,'meta-inbox-row');
  row.append(el('strong',c.display_name+' · '+(c.channel==='instagram'?'Instagram':'Facebook')));
  const fields=[c.suggested.date,c.suggested.time,c.suggested.stylist,c.suggested.service].filter(Boolean);
  row.append(el('p',fields.join(' · ')||'ยังระบุวันเวลาหรือบริการไม่ครบ'));
  if(c.possible_existing?.length)row.append(el('p','พบคิวที่อาจตรงกัน #'+c.possible_existing.map(b=>b.id).join(', #'),'meta-inbox-warning'));
  else row.append(el('p','ยังไม่ได้ยืนยันว่าตกค้าง','meta-inbox-hint'));
  const actions=el('div',undefined,'meta-inbox-actions');actions.append(button('ลงคิว',()=>openReview(c)),button('ลบแจ้งเตือน',async()=>{if(busy||!confirm('ลบแจ้งเตือนนี้จากทุกเครื่อง? ข้อความต้นฉบับใน Meta จะไม่ถูกลบ'))return;busy=true;try{await api('dismiss',true,key(c));}catch(e){error(e);}finally{busy=false;}await scan(false);}),button('ดูข้อความ',()=>openReview(c)));row.append(actions);list.append(row);
 }
 if(!data.candidates.length)list.append(el('p','ไม่พบข้อความที่ตรงเงื่อนไขในข้อมูลที่อ่านได้'));
 }catch(e){if(id===serial)error(e);}finally{busy=false;}
}
function openReview(c){
 if(busy)return;
 review.replaceChildren();list.hidden=true;const h=el('h3','ตรวจข้อมูลก่อนจอง');review.append(h);
 review.append(el('p',c.display_name+' · '+(c.channel==='instagram'?'Instagram':'Facebook')));
 for(const m of c.excerpt||[]){const t=el('p',m.text,'meta-inbox-excerpt');review.append(t);}
 if(c.ambiguous)review.append(el('p','พบหลายค่าที่อาจขัดกัน กรุณาตรวจบทสนทนาต้นฉบับ','meta-inbox-warning'));
 if(c.possible_existing?.length)review.append(el('p','พบคิวที่อาจซ้ำ: '+c.possible_existing.map(b=>'#'+b.id+' '+b.date+' '+String(b.time).slice(0,5)+' '+b.stylist).join(' · '),'meta-inbox-warning'));
 const form=el('form',undefined,'meta-inbox-draft'),inputs={};form.addEventListener('submit',event=>event.preventDefault());
 for(const [key,label,type] of [['name','ชื่อลูกค้า','text'],['phone','เบอร์โทร','tel'],['date','วันที่นัด','date'],['time','เวลานัด','time'],['service','บริการ','text']]){
  const field=el('label',label),input=el('input');input.type=type;input.value=c.suggested[key]||'';input.maxLength=200;field.append(input);form.append(field);inputs[key]=input;
 }
 const staff=el('select');for(const [value,label] of [['','เลือกช่าง'],['Bank','Bank'],['Sindy','Sindy']]){const o=el('option',label);o.value=value;staff.append(o);}staff.value=c.suggested.stylist||'';
 const staffLabel=el('label','ช่าง');staffLabel.append(staff);form.append(staffLabel);
 const gender=el('select');for(const [value,label] of [['','เลือกเพศตามข้อมูลจริง'],['male','ชาย'],['female','หญิง']]){const o=el('option',label);o.value=value;gender.append(o);}
 const genderLabel=el('label','เพศ');genderLabel.append(gender);form.append(genderLabel);
 const deposit=el('select');for(const [v,l] of [['','เลือกสถานะมัดจำ'],['none','ไม่เก็บมัดจำ'],['pending','รอมัดจำ'],['paid','มัดจำแล้ว']]){const o=el('option',l);o.value=v;deposit.append(o);}const depositLabel=el('label','มัดจำ (Sindy)');depositLabel.append(deposit);const amount=el('input');amount.type='number';amount.min='0.01';amount.step='0.01';const amountLabel=el('label','ยอดมัดจำ (บาท)');amountLabel.append(amount);form.append(depositLabel,amountLabel);const renderDeposit=()=>{depositLabel.hidden=staff.value!=='Sindy';amountLabel.hidden=staff.value!=='Sindy'||!['pending','paid'].includes(deposit.value);};staff.addEventListener('change',renderDeposit);deposit.addEventListener('change',renderDeposit);renderDeposit();
 form.append(el('p','ตรวจข้อมูลก่อนบันทึก ระบบใช้กฎตรวจสอบคิวเดิมและล้างแจ้งเตือนทุกเครื่องเมื่อบันทึกสำเร็จ','meta-inbox-hint'));
 const apply=button('ยืนยันลงคิว',()=>void prefill(),'primary');form.append(apply,button('กลับรายการ',()=>{review.replaceChildren();list.hidden=false;}));review.append(form);
 async function prefill(){
  if(busy)return;const draft=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]));
  if(!draft.name||!staff.value||!gender.value||!draft.date||!draft.time||!draft.service){error(Error('กรุณาระบุข้อมูลลูกค้า ช่าง เพศ วัน เวลา และบริการให้ครบ'));return;}
  if(draft.date<getTodayTH()){error(Error('ไม่สามารถนำคิวในอดีตไปจองใหม่'));return;}
  if(staff.value==='Bank'&&draft.service!==(gender.value==='male'?'ตัดผมชาย':'ตัดผมหญิง')){error(Error('บริการของ Bank ต้องตรงกับเพศลูกค้า'));return;}
  const booking={...draft,stylist:staff.value,gender:gender.value,duration_minutes:staff.value==='Bank'&&gender.value==='female'?120:60};
  if(staff.value==='Sindy'){if(!deposit.value){error(Error('กรุณาเลือกสถานะมัดจำ'));return;}const value=deposit.value==='none'?0:Math.round(Number(amount.value)*100);if(deposit.value!=='none'&&(!Number.isSafeInteger(value)||value<=0)){error(Error('กรุณาระบุยอดมัดจำ'));return;}booking.deposit={status:deposit.value,amount_satang:value};}
  if(c.possible_existing?.length){error(Error('พบคิวที่อาจซ้ำ กรุณาตรวจคิวเดิมก่อน หรือเลือกลบแจ้งเตือนหากลงแล้ว'));return;}
  busy=true;apply.disabled=true;x.disabled=true;
  try{
   const result=await api('import',true,{...key(c),booking});
   if(!result.booking_id)throw Error('ไม่สามารถยืนยันการบันทึกคิว');
   showToast('ลงคิว #'+result.booking_id+' สำเร็จ');try{await loadBookings();await loadCalendar();renderCalendarStats();}catch{/* Booking succeeded; existing refresh will update calendar. */}
  }catch(e){error(e);return;}finally{busy=false;apply.disabled=false;x.disabled=false;}
  await scan(false);void updateCount();

 }
}
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
dialog.addEventListener('close',()=>{oauthPendingUntil=0;serial++;list.hidden=false;list.replaceChildren();review.replaceChildren();controls.replaceChildren();});
document.addEventListener('adore:login-required',()=>{badge.hidden=true;if(dialog.open)dialog.close();});
setInterval(()=>void updateCount(true),15000);
new MutationObserver(()=>{if(loginOverlay.classList.contains('hidden'))void updateCount(true);}).observe(loginOverlay,{attributes:true,attributeFilter:['class']});
void updateCount(true);
window.addEventListener('focus',()=>{void finishOAuth(true);void updateCount(true);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void finishOAuth(true);void updateCount(true);}});
setInterval(()=>void finishOAuth(true),8000);
window.addEventListener('pageshow',()=>void updateCount(true));
})();
