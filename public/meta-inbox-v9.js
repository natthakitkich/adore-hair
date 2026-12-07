(() => {
'use strict';
const $=id=>document.getElementById(id);
const anchor=$('ownerSettingsActions'),settings=$('ownerSettingsDialog');
if(!anchor||!settings||!$('bookingForm'))return;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn,cls='ghost')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;};
const menu=button('แชตจองคิว',()=>{settings.close();dialog.showModal();void refresh();});menu.id='metaInboxOpen';anchor.append(menu);
const dialog=el('dialog');dialog.id='metaInboxDialog';dialog.setAttribute('aria-labelledby','metaInboxTitle');
const heading=el('h2','แชตจองคิว');heading.id='metaInboxTitle';
const header=el('div',undefined,'meta-inbox-header'),x=button('×',()=>dialog.close());x.setAttribute('aria-label','ปิดหน้าต่าง');header.append(heading,x);
const body=el('div',undefined,'meta-inbox-body'),status=el('p','','meta-inbox-status');status.setAttribute('role','status');
const controls=el('div',undefined,'meta-inbox-actions'),list=el('div'),review=el('div');
body.append(status,controls,list,review,button('ปิด',()=>dialog.close()));dialog.append(header,body);document.body.append(dialog);
let busy=false,serial=0;
async function api(path,post=false){const res=await ownerFetch('/owner/meta-inbox/'+path,{cache:'no-store',...(post?{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}:{})});const data=await res.json().catch(()=>null);if(!res.ok)throw Error(data?.error||'ทำรายการไม่สำเร็จ');return data;}
function error(e){status.textContent=e.message||'ทำรายการไม่สำเร็จ';}
async function refresh(){
 const id=++serial;controls.replaceChildren();list.hidden=false;list.replaceChildren();review.replaceChildren();status.textContent='กำลังตรวจสอบการเชื่อมต่อ…';
 try{
 const data=await api('status');if(id!==serial||!dialog.open)return;
 if(!data.configured){status.textContent='ยังไม่ได้ตั้งค่าการเชื่อม Meta สำหรับร้าน';return;}
 if(!data.connected){
  status.textContent='เชื่อม Facebook Page และ Instagram ที่ผูกกับเพจร้าน ผ่าน Meta โดยตรง';
  controls.append(button('เชื่อมต่อ Meta',async()=>{
   if(busy)return;busy=true;
   try{
    const {url}=await api('start',true);if(id!==serial||!dialog.open)return;
    const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='www.facebook.com')throw Error('ลิงก์เข้าสู่ระบบไม่ถูกต้อง');
    const link=el('a','เปิดหน้าล็อกอิน Meta');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';
    controls.replaceChildren(link,button('ตรวจสอบการเชื่อมต่อ',async()=>{
     if(busy)return;busy=true;
     try{const result=await api('finish',true);if(result.connected)await refresh();else status.textContent='ยังไม่ได้รับการอนุญาต กรุณาทำรายการในแท็บ Meta ให้เสร็จ';}catch(e){error(e);}finally{busy=false;}
    }));status.textContent='เปิดหน้าล็อกอิน แล้วกลับมากดตรวจสอบการเชื่อมต่อ';
   }catch(e){error(e);}finally{busy=false;}
  }));
 }else{
  status.textContent='เชื่อมต่อ '+[data.page,data.instagram?'Instagram @'+data.instagram:'ยังไม่พบ Instagram ที่ผูกกับเพจ'].join(' · ');
  controls.append(button('ตรวจข้อความจอง',()=>void scan()),button('ยกเลิกการเชื่อมต่อ',async()=>{if(!confirm('ยกเลิกการเชื่อมต่อ Meta บนเซสชันนี้?'))return;try{await api('disconnect',true);await refresh();}catch(e){error(e);}}));
 }
 }catch(e){if(id===serial)error(e);}
}
async function scan(){
 if(busy||!dialog.open)return;busy=true;const id=++serial;list.hidden=false;list.replaceChildren();review.replaceChildren();status.textContent='กำลังค้นหาข้อความที่อาจเกี่ยวกับการจอง…';
 try{
 const data=await api('candidates');if(id!==serial||!dialog.open)return;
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
  row.append(button('ตรวจรายละเอียด',()=>openReview(c)));list.append(row);
 }
 if(!data.candidates.length)list.append(el('p','ไม่พบข้อความที่ตรงเงื่อนไขในข้อมูลที่อ่านได้'));
 }catch(e){if(id===serial)error(e);}finally{busy=false;}
}
function openReview(c){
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
 form.append(el('p','ระบบจะนำข้อมูลไปยังแบบฟอร์มจองเดิมเท่านั้น ต้องตรวจเวลาว่างและกดบันทึกเอง','meta-inbox-hint'));
 const apply=button('นำไปกรอกคิว',()=>void prefill());form.append(apply,button('กลับรายการ',()=>{review.replaceChildren();list.hidden=false;}));review.append(form);
 async function prefill(){
  if(busy)return;const draft=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]));
  if(!draft.name||!staff.value||!gender.value||!draft.date||!draft.time||!draft.service){error(Error('กรุณาระบุข้อมูลลูกค้า ช่าง เพศ วัน เวลา และบริการให้ครบ'));return;}
  if(draft.date<getTodayTH()){error(Error('ไม่สามารถนำคิวในอดีตไปจองใหม่'));return;}
  if(staff.value==='Bank'&&draft.service!==(gender.value==='male'?'ตัดผมชาย':'ตัดผมหญิง')){error(Error('บริการของ Bank ต้องตรงกับเพศลูกค้า'));return;}
  const tab=document.querySelector('.tab[data-tab="'+staff.value+'"]');if(!tab||tab.hidden){error(Error('ไม่พบช่างที่เลือก'));return;}
  if(['name','phone','note','depositAmount'].some(id=>$(id)?.value?.trim())||($('serviceChoice')&&!$('serviceChoice').hidden&&$('serviceChoice').value)||$('depositStatus')?.value==='paid'||$('depositSlip')?.files?.length){error(Error('มีคิวที่กำลังกรอกอยู่ กรุณาบันทึกหรือยกเลิกร่างเดิมก่อนนำเข้าข้อมูล'));return;}
  if(c.possible_existing?.length&&!confirm('พบคิวที่อาจซ้ำ กรุณายืนยันว่าได้ตรวจสอบแล้วก่อนนำไปกรอก'))return;
  busy=true;apply.disabled=true;const token=++serial;
  try{
   await loadClosedDays();if(token!==serial||!dialog.open)return;
   if(closedDays.has(draft.date))throw Error('ร้านปิดในวันที่เลือก');
   selectedDate=draft.date;const [y,m]=draft.date.split('-').map(Number);viewYear=y;viewMonth=m-1;
   renderCalendar();renderCalendarStats();tab.click();
   const radio=document.querySelector('[name=gender][value="'+gender.value+'"]');if(!radio)throw Error('ไม่พบช่องเลือกเพศ');
   radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));
   $('name').value=draft.name;$('phone').value=draft.phone;$('note').value='';
   if(staff.value!=='Bank'){
    const choice=$('serviceChoice');if(!choice)throw Error('ไม่พบช่องบริการ');
    choice.value=[...choice.options].some(o=>o.value===draft.service)?draft.service:'other';choice.dispatchEvent(new Event('change',{bubbles:true}));
    if(choice.value==='other'){$('service').value=draft.service;$('service').dispatchEvent(new Event('input',{bubbles:true}));}
   }
   await loadBookings();if(token!==serial||!dialog.open)return;
   const option=[...$('time').options].find(o=>o.value.slice(0,5)===draft.time&&!o.disabled);
   $('time').value=option&&!$('time').disabled?option.value:'';$('time').dispatchEvent(new Event('change',{bubbles:true}));
   dialog.close();$('bookingForm').scrollIntoView({block:'start'});showToast(option?'นำข้อมูลมาแล้ว กรุณาตรวจสอบก่อนกดจอง':'นำข้อมูลมาแล้ว เวลานี้ยังไม่พร้อมจอง กรุณาเลือกเวลาเอง');
  }catch(e){error(e);}finally{busy=false;apply.disabled=false;}
 }
}
dialog.addEventListener('close',()=>{serial++;list.hidden=false;list.replaceChildren();review.replaceChildren();controls.replaceChildren();});
document.addEventListener('adore:login-required',()=>{if(dialog.open)dialog.close();});
})();
