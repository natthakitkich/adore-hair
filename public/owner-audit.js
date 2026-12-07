(() => {
  'use strict';
  const settings=document.getElementById('ownerSettingsDialog');
  const settingsActions=document.getElementById('ownerSettingsActions');
  const settingsButton=document.getElementById('ownerSettingsBtn');
  if (!settings || !settingsActions || !settingsButton) return;
  const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
  const open=make('button','ประวัติคิว','ghost');open.id='ownerAuditBtn';open.type='button';settingsActions.append(open);settingsButton.hidden=false;
  const dialog=make('dialog');dialog.id='ownerAuditDialog';dialog.setAttribute('aria-label','ประวัติการเปลี่ยนแปลงคิว');
  const title=make('h2','ประวัติการเปลี่ยนแปลงคิว');
  const v8=document.documentElement.dataset.deviceHistoryV8==='true';
  const description=make('p',v8?'แสดงการเพิ่ม แก้ไข ลบคิว และอุปกรณ์ที่ทำรายการ':'แสดงการเพิ่ม แก้ไข และลบคิวในช่วงข้อมูลที่ยังไม่หมดอายุ ไม่แสดงชื่อหรือเบอร์โทรลูกค้า','audit-description');
  const status=make('p','','audit-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const list=make('div');list.id='ownerAuditList';
  const controls=make('div',undefined,'audit-controls');
  const refresh=make('button','ล่าสุด','ghost'),older=make('button','เก่ากว่า','ghost'),close=make('button','ปิด','ghost');
  for(const b of [refresh,older,close])b.type='button';
  older.disabled=true;controls.append(refresh,older,close);
  dialog.append(title,description,status,list,controls);document.body.append(dialog);
  let cursor=null,version=0;
  const actions={INSERT:'เพิ่มคิว',UPDATE:'แก้ไขคิว',DELETE:'ลบคิว'};
  const fields={date:'วันที่',time:'เวลา',stylist:'ช่าง',duration_minutes:'ระยะเวลา',name:'ชื่อลูกค้า',phone:'เบอร์โทร',service:'บริการ',note:'หมายเหตุ/ข้อมูลมัดจำ',gender:'เพศ',is_special:'ประเภทคิว',online_request_id:'การเชื่อมโยงคำขอ',sindy_overlap_confirmed:'ยืนยันรับคิวแทรก',deposit_status:'สถานะมัดจำ',deposit_amount_satang:'ยอดมัดจำ',has_slip:'สลิป',slip:'เปลี่ยนสลิป'};
  if(v8)dialog.classList.add('audit-compact-v8');
  const dateFormat=new Intl.DateTimeFormat('th-TH',{day:'numeric',month:'short',year:'2-digit',timeZone:'Asia/Bangkok'});
  const timeFormat=new Intl.DateTimeFormat('th-TH',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Bangkok'});
  const day=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'ไม่ทราบวันที่':dateFormat.format(d);};
  const time=value=>value?String(value).slice(0,5):'—';
  const money=value=>Number(value/100).toLocaleString('th-TH',{maximumFractionDigits:2})+' ฿';
  const depositLabels={none:'ไม่มีมัดจำ',pending:'รอมัดจำ',paid:'มัดจำแล้ว'};
  function formatChange(key,val){
    if(val==null||val==='')return '—';
    if(key==='deposit_amount_satang')return money(val);
    if(key==='deposit_status')return depositLabels[val]||String(val);
    if(key==='date')return day(val);
    if(key==='time')return time(val);
    if(key==='gender')return ({male:'ชาย',female:'หญิง'})[val]||String(val);
    if(key==='is_special')return val?'คิวพิเศษ':'คิวปกติ';
    if(key==='has_slip')return val?'มีสลิป':'ไม่มีสลิป';
    return typeof val==='boolean'?(val?'ใช่':'ไม่ใช่'):String(val);
  }
  function compactEntry(entry){
    const card=make('article',undefined,'audit-entry audit-compact-entry');
    const header=make('div',undefined,'audit-compact-header');
    const action=make('strong',({INSERT:'สร้าง',UPDATE:'แก้ไข',DELETE:'ลบ'})[entry.action]||'เปลี่ยนแปลง','audit-action');
    action.dataset.action=entry.action;
    header.append(action,make('strong','#'+entry.booking_id,'audit-booking-id'),make('span',day(entry.event_at)+' '+timeFormat.format(new Date(entry.event_at)),'audit-event-time'));
    card.append(header);
    const snapshot=(entry.action==='DELETE'?entry.before_data:entry.after_data)||{};
    const linked=entry.current_booking;
    const name=entry.customer_name||snapshot.name||linked?.name||'ไม่ทราบชื่อลูกค้า';
    const service=entry.service||snapshot.service||linked?.service||'ไม่ทราบบริการ';
    card.append(make('p',[name,entry.stylist||snapshot.stylist||'ไม่ทราบช่าง',service].join(' · '),'audit-booking-summary'));
    if(linked)card.append(make('p','ชื่อ/บริการจากคิวปัจจุบัน','audit-legacy-source'));
    const appointment=[day(entry.booking_date)+' '+time(entry.booking_time)];
    if(snapshot.is_special===true)appointment.push('คิวพิเศษ');
    if(snapshot.deposit_status&&snapshot.deposit_status!=='none')appointment.push((depositLabels[snapshot.deposit_status]||'มัดจำ')+(snapshot.deposit_amount_satang!=null?' '+money(snapshot.deposit_amount_satang):''));
    card.append(make('p','นัด '+appointment.join(' · '),'audit-appointment'));
    if(entry.action==='UPDATE'){
      const changes=[];
      for(const field of entry.changed_fields||[]){
        if(field==='duration_minutes')continue;
        const label=fields[field]||'ข้อมูลอื่น';
        if(entry.before_data&&entry.after_data&&(Object.hasOwn(entry.before_data,field)||Object.hasOwn(entry.after_data,field))){
          changes.push(label+' '+formatChange(field,entry.before_data[field])+' → '+formatChange(field,entry.after_data[field]));
        }else{changes.push(label+' (เปลี่ยนแปลง)');}
      }
      if(changes.length)card.append(make('p',changes.join(' · '),'audit-changes'));
    }
    const device=entry.device_id?(entry.device_name||entry.platform||'ยังไม่ได้ตั้งชื่อ')+' · '+String(entry.device_id).slice(-8):'ไม่ทราบ (ข้อมูลเดิม)';
    card.append(make('p','จาก '+device,'audit-device'));
    return card;
  }
  async function load(before=null){
    const seq=++version;refresh.disabled=older.disabled=true;status.textContent='กำลังโหลด…';list.replaceChildren();cursor=null;
    try{
      const response=await ownerFetch('/owner/audit'+(before?'?before='+encodeURIComponent(before):''),{cache:'no-store'});
      if(seq!==version)return;
      if(!response.ok)throw Error('ไม่สามารถโหลดประวัติคิวได้');
      const data=await response.json();if(seq!==version)return;
      for(const entry of data.events){
        if(v8){list.append(compactEntry(entry));continue;}
        const card=make('article',undefined,'audit-entry');
        card.append(make('strong',(actions[entry.action]||'เปลี่ยนแปลง')+' · #'+entry.booking_id));
        card.append(make('p','บันทึกเมื่อ '+new Date(entry.event_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})));
        card.append(make('p','คิว '+entry.booking_date+' '+String(entry.booking_time).slice(0,5)+' · '+entry.stylist));
        if(entry.changed_fields.length)card.append(make('p','แก้ไข: '+entry.changed_fields.map(f=>fields[f]||'ข้อมูลอื่น').join(', ')));
        list.append(card);
      }
      cursor=data.next_cursor;status.textContent=data.events.length?'แสดง '+data.events.length+' รายการ':'ไม่พบประวัติคิว';
    }catch(e){if(seq===version)status.textContent='โหลดประวัติคิวไม่สำเร็จ กรุณาลองใหม่';}
    finally{if(seq===version){refresh.disabled=false;older.disabled=!cursor;}}
  }
  function clear(){version++;list.replaceChildren();status.textContent='';cursor=null;older.disabled=true;}
  open.onclick=()=>{if(settings.open)settings.close();if(!dialog.open)dialog.showModal();void load();};
  refresh.onclick=()=>void load();older.onclick=()=>{if(cursor)void load(cursor);};
  close.onclick=()=>dialog.close();
  dialog.addEventListener('close',clear);
  document.addEventListener('adore:login-required',()=>{clear();if(dialog.open)dialog.close();});
})();
