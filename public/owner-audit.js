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
  const description=make('p',v8?'แสดงผู้ดำเนินการตามอุปกรณ์ที่ลงทะเบียน ไม่ใช่การยืนยันตัวบุคคล ประวัติเดิมอาจไม่ระบุอุปกรณ์':'แสดงการเพิ่ม แก้ไข และลบคิวในช่วงข้อมูลที่ยังไม่หมดอายุ ไม่แสดงชื่อหรือเบอร์โทรลูกค้า','audit-description');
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
  async function load(before=null){
    const seq=++version;refresh.disabled=older.disabled=true;status.textContent='กำลังโหลด…';list.replaceChildren();cursor=null;
    try{
      const response=await ownerFetch('/owner/audit'+(before?'?before='+encodeURIComponent(before):''),{cache:'no-store'});
      if(seq!==version)return;
      if(!response.ok)throw Error('ไม่สามารถโหลดประวัติคิวได้');
      const data=await response.json();if(seq!==version)return;
      for(const entry of data.events){
        const card=make('article',undefined,'audit-entry');
        card.append(make('strong',(actions[entry.action]||'เปลี่ยนแปลง')+' · #'+entry.booking_id));
        card.append(make('p','บันทึกเมื่อ '+new Date(entry.event_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})));
        card.append(make('p','คิว '+entry.booking_date+' '+String(entry.booking_time).slice(0,5)+' · '+entry.stylist));
        if(v8){
          card.append(make('p','ลูกค้า: '+(entry.customer_name||'ไม่มีข้อมูลย้อนหลัง')+(entry.service?' · '+entry.service:'')));
          card.append(make('p','อุปกรณ์: '+(entry.device_id?[entry.device_name||entry.platform||'ยังไม่ได้ตั้งชื่อ',entry.owner_name,entry.model,'รหัส '+entry.device_id.slice(-8)].filter(Boolean).join(' · '):'ไม่ทราบ (ข้อมูลเดิม)')));
          if(entry.action==='UPDATE'&&entry.before_data&&entry.after_data){
            const format=(key,val)=>val==null?'—':key==='deposit_amount_satang'?String(Number(val)/100)+' บาท':key==='time'?String(val).slice(0,5):typeof val==='boolean'?(val?'ใช่':'ไม่ใช่'):String(val);
            for(const field of entry.changed_fields){
              if(Object.hasOwn(entry.before_data,field)||Object.hasOwn(entry.after_data,field)){
                card.append(make('p',(fields[field]||field)+': '+format(field,entry.before_data[field])+' → '+format(field,entry.after_data[field])));
              }
            }
          }
        }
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
