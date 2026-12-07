(() => {
  'use strict';
  if(document.documentElement.dataset.deviceHistoryV8!=='true')return;
  const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const normalize=value=>{
    let n=String(value||'').trim().replace(/[\s().-]/g,'');
    if(/^(\+66|0066|66)[1-9][0-9]{7,8}$/.test(n))n='0'+n.replace(/^(\+66|0066|66)/,'');
    return /^0[1-9][0-9]{7,8}$/.test(n)?n:null;
  };
  for(const [phoneId,nameId,serviceId] of [['phone','name','service'],['editPhone','editName','editService']]){
    const phone=document.getElementById(phoneId),name=document.getElementById(nameId),service=document.getElementById(serviceId);
    if(!phone||!name||!service)continue;
    const panel=make('section');panel.hidden=true;panel.className='customer-history-v8';
    const title=make('strong','ประวัติจากเบอร์โทร');
    const explanation=make('p','เบอร์เดียวกันอาจมีผู้ใช้หลายคน โปรดตรวจสอบก่อนนำข้อมูลไปใช้');
    const status=make('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const list=make('div');
    const reload=make('button','ค้นหาประวัติ');reload.type='button';reload.className='ghost';
    panel.append(title,explanation,status,list);
    phone.after(reload,panel);
    let generation=0,timer=null,controller=null;
    const clear=()=>{generation++;clearTimeout(timer);controller?.abort();controller=null;panel.hidden=true;list.replaceChildren();status.textContent='';};
    function schedule(immediate=false){
      clear();
      const key=normalize(phone.value);
      if(!key){if(immediate){panel.hidden=false;status.textContent='กรุณากรอกเบอร์โทรไทยให้ครบก่อนค้นหา';}return;}
      const seq=generation;timer=setTimeout(()=>void load(key,seq),immediate?0:500);
    }
    async function load(key,seq){
      if(seq!==generation||normalize(phone.value)!==key)return;
      controller=new AbortController();
      panel.hidden=false;status.textContent='กำลังค้นหา…';
      try{
        const response=await ownerFetch('/owner/customer-history',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({phone:key}),signal:controller.signal});
        if(!response.ok)throw Error('โหลดไม่สำเร็จ');
        const data=await response.json();
        if(seq!==generation||normalize(phone.value)!==key)return;
        status.textContent=data.count?'พบ '+data.count+' รายการที่ใช้เบอร์นี้ (แสดงล่าสุดไม่เกิน 10 คิว)':'ไม่พบคิวจากเบอร์นี้';
        if(!data.count)return;
        function useValue(input,value){
          if(!value||input.disabled||input.readOnly)return;
          if(input.value&&input.value!==value&&!window.confirm('แทนที่ข้อมูลที่กรอกอยู่ด้วยข้อมูลจากประวัติ?'))return;
          input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
        }
        if(data.services.length){
          list.append(make('strong','บริการที่เคยจองบ่อย'));
          for(const item of data.services){
            const row=make('div');row.append(make('span',item.service+' · '+item.n+' คิว '));
            const button=make('button','เลือกบริการ');button.type='button';button.className='ghost';
            button.onclick=()=>{if(normalize(phone.value)===key)useValue(service,item.service);};
            row.append(button);list.append(row);
          }
        }
        list.append(make('strong','รายการจองล่าสุด (ไม่ใช่การยืนยันว่าเข้ารับบริการแล้ว)'));
        for(const entry of data.bookings){
          const row=make('article');row.append(make('p',[entry.date,String(entry.time).slice(0,5),entry.stylist,entry.name,entry.service].filter(Boolean).join(' · ')));
          const pick=make('button','ใช้ชื่อนี้');pick.type='button';pick.className='ghost';pick.onclick=()=>{if(normalize(phone.value)===key)useValue(name,entry.name);};row.append(pick);list.append(row);
        }
      }catch(e){if(seq===generation&&e.name!=='AbortError'){list.replaceChildren();status.textContent='โหลดประวัติไม่สำเร็จ กรุณากดค้นหาอีกครั้ง';}}
    }
    phone.addEventListener('input',()=>schedule());reload.onclick=()=>schedule(true);
    phone.form?.addEventListener('reset',clear);
    // Programmatic form updates may not dispatch input; hide stale results on close or when context changes.
    const host=phone.closest('dialog');host?.addEventListener('close',clear);
    document.getElementById('closeEdit')?.addEventListener('click',clear);
    document.addEventListener('adore:login-required',clear);
    const observer=new MutationObserver(()=>{if(panel.hidden)return;const visible=phone.getClientRects().length>0;if(!visible)clear();});
    if(host)observer.observe(host,{attributes:true,attributeFilter:['class','open','hidden','style']});
    phone.addEventListener('focus',()=>{if(!panel.hidden)clear();});
    phone.form?.addEventListener('submit',clear);
  }
})();