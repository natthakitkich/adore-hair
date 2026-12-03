(() => {
'use strict';
if(document.documentElement.dataset.sindyDeposits!=='true')return;
const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const money=n=>(Number(n)/100).toLocaleString('th-TH',{maximumFractionDigits:2});
function panel(prefix,anchor,staff,kind){
  const box=el('fieldset');box.className='deposit-panel';box.hidden=true;
  const title=el('legend','มัดจำ');box.append(title);
  const status=el('select');status.id=prefix+'Status';status.hidden=true;status.setAttribute('aria-hidden','true');
  const choices=el('div');choices.className='deposit-choices';choices.setAttribute('role','group');choices.setAttribute('aria-label','ได้รับมัดจำแล้วหรือไม่');
  const buttons={};for(const [value,text] of [['none','ไม่'],['paid','ใช่']]){const b=el('button',text);b.type='button';b.className='deposit-choice';b.id=prefix+(value==='paid'?'Yes':'No');b.onclick=()=>{status.value=value;status.dispatchEvent(new Event('change'));};buttons[value]=b;choices.append(b);}
  const legacy=el('small');legacy.className='deposit-legacy';
  const amount=el('input');amount.id=prefix+'Amount';amount.type='text';amount.inputMode='numeric';amount.placeholder='0';amount.maxLength=12;amount.autocomplete='off';
  // Reject invalid edits rather than stripping characters (e.g. 500.25 must
  // never silently become 50025). Keep an untouched historic fractional amount.
  let lastAmount='',historicAmount='';
  const digits=value=>/^\d{0,7}$/.test(value);
  amount.addEventListener('beforeinput',e=>{
    if(!e.isComposing&&e.inputType?.startsWith('insert')&&typeof e.data==='string'&&!/^\d+$/.test(e.data))e.preventDefault();
  });
  amount.addEventListener('input',e=>{
    if(e.isComposing)return;
    if(digits(amount.value)){historicAmount='';lastAmount=amount.value;return;}
    if(historicAmount&&amount.value===historicAmount){lastAmount=amount.value;return;}
    amount.value=lastAmount;
  });
  amount.addEventListener('compositionend',()=>amount.dispatchEvent(new Event('input',{bubbles:true})));
  const file=el('input');file.type='file';file.accept='image/*';file.id=prefix+'Slip';
  const amountRow=el('div');const label=el('label','ยอดมัดจำ (บาท)');label.htmlFor=amount.id;amountRow.append(label,amount);
  const slipRow=el('div');const fileLabel=el('label','แนบสลิป (ไม่บังคับ)');fileLabel.htmlFor=file.id;
  const note=el('small','รูปภาพจะถูกลดขนาดก่อนจัดเก็บ');note.className='muted';
  const message=el('div');message.className='deposit-message';message.setAttribute('role','status');
  const view=el('a','ดูสลิปเดิม');view.target='_blank';view.rel='noopener noreferrer';view.className='deposit-view';view.hidden=true;
  const remove=el('button','ลบสลิปเดิม');remove.type='button';remove.className='ghost';remove.hidden=true;
  const clear=el('button','ยกเลิกรูปที่เลือก');clear.type='button';clear.className='ghost';clear.hidden=true;
  slipRow.append(fileLabel,file,note,clear);box.append(status,choices,legacy,amountRow,slipRow,view,remove,message);
  anchor.before(box);
  let current=null, image=null, reading=false, failure=false, removed=false, generation=0, lastStaff=null;
  function render(){
    box.hidden=staff()!=='Sindy';if(box.hidden)return;
    for(const [value,button] of Object.entries(buttons))button.setAttribute('aria-pressed',String(status.value===value));
    legacy.hidden=!['unrecorded','pending'].includes(status.value);
    legacy.textContent=status.value==='pending'?'คิวเดิม: รอมัดจำ '+money(current?.deposit?.amount_satang||0)+' บาท · เลือกใช่หรือไม่เมื่อต้องการเปลี่ยนสถานะ':'คิวเดิม: ยังไม่มีข้อมูลมัดจำในระบบใหม่';
    amountRow.hidden=status.value!=='paid';
    slipRow.hidden=status.value!=='paid';
    view.hidden=!current?.deposit?.has_slip||removed;
    remove.hidden=view.hidden;
    clear.hidden=!image&&!reading&&!failure;
  }
  function clearFile(){generation++;image=null;reading=false;failure=false;file.value='';message.textContent='';render();}
  function reset(booking=null){
    current=booking;removed=false;clearFile();
    const d=booking?.deposit;
    status.replaceChildren(...[['unrecorded','เดิม'],['pending','รอมัดจำเดิม'],['paid','ใช่'],['none','ไม่']].map(([v,t])=>new Option(t,v)));
    status.value=d?.status||(kind==='edit'?'unrecorded':'none');
    amount.value=d?.amount_satang?String(d.amount_satang/100):'';
    historicAmount=amount.value.includes('.')?amount.value:'';lastAmount=amount.value;
    if(booking?.id)view.href='/owner/deposits/'+encodeURIComponent(booking.id)+'/slip';else view.removeAttribute('href');
    lastStaff=staff();render();
  }
  function sync(){if(staff()!==lastStaff){reset();}else render();}
  status.onchange=()=>{if(status.value!=='paid'){clearFile();if(current?.deposit?.has_slip&&!removed){if(window.confirm('เปลี่ยนเป็นไม่มัดจำและลบสลิปเดิมเมื่อบันทึกคิว?'))removed=true;else status.value='paid';}}else{removed=false;}render();};
  clear.onclick=clearFile;
  remove.onclick=()=>{if(window.confirm('ยืนยันลบหลักฐานการโอนเดิมเมื่อบันทึกคิว?')){removed=true;message.textContent='จะลบสลิปเดิมเมื่อบันทึก';render();}};
  file.onchange=async()=>{
    const selected=file.files?.[0];const token=++generation;image=null;failure=false;reading=Boolean(selected);message.textContent=reading?'กำลังเตรียมรูปภาพ…':'';render();if(!selected)return;
    try{
      if(selected.size>20*1024*1024)throw Error('รูปภาพใหญ่เกิน 20 MB');
      const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('ไม่สามารถอ่านไฟล์'));reader.readAsDataURL(selected);});
      {
        const img=new Image();img.src=url;await img.decode();
        if(!img.naturalWidth||!img.naturalHeight)throw Error('ไม่สามารถอ่านรูปภาพ');
        const canvas=el('canvas');const scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));
        canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
        let data='';for(const quality of [.9,.82,.72,.62,.5,.4]){data=canvas.toDataURL('image/jpeg',quality).split(',')[1]||'';if(data.length<=682668&&Math.floor(data.length*3/4)-(data.endsWith('==')?2:data.endsWith('=')?1:0)<=512000)break;}
        if(!data||data.length>682668||Math.floor(data.length*3/4)>512002)throw Error('รูปภาพยังใหญ่เกิน 500 KB กรุณาเลือกรูปใหม่');
        if(token!==generation)return;image=data;removed=false;message.textContent='เตรียมสลิปแล้ว พร้อมบันทึก';
      }
    }catch(e){if(token!==generation)return;failure=true;message.textContent=e.message||'ไม่สามารถเตรียมรูปภาพ กรุณาเลือก JPEG หรือ PNG';}
    finally{if(token===generation){reading=false;render();}}
  };
  function payload(){
    if(staff()!=='Sindy'||['unrecorded','pending'].includes(status.value))return undefined;
    if(reading||failure)throw Error('กรุณารอให้สลิปพร้อม หรือยกเลิกรูปที่เลือก');
    let cents=0;
    if(status.value!=='none'){
      const raw=amount.value.trim();
      if(!/^\d{1,7}$/.test(raw)&&!(historicAmount&&raw===historicAmount))throw Error('กรุณาระบุยอดมัดจำเป็นจำนวนเต็มบาท (ตัวเลขเท่านั้น)');
      const [whole,fraction='']=raw.split('.');cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
      if(cents<=0||cents>100000000)throw Error('กรุณาระบุยอดมัดจำที่ถูกต้อง');
    }
    if(status.value!=='paid'&&current?.deposit?.has_slip&&!removed)throw Error('กรุณายืนยันลบสลิปเดิมก่อนเปลี่ยนสถานะ');
    return {status:status.value,amount_satang:cents,...(image?{slip_jpeg:image}:removed?{remove_slip:true}:{})};
  }
  reset();return {box,reset,sync,payload};
}
const main=panel('deposit',document.getElementById('note').closest('.full')||document.getElementById('note').parentElement,()=>selectedStylist,'create');
main.box.classList.add('full');
const edit=panel('editDeposit',document.getElementById('editNote').previousElementSibling,()=>editingBooking?.stylist,'edit');
const special=panel('specialDeposit',document.getElementById('shSpecialNote').previousElementSibling,()=>document.getElementById('shSpecialStylist').value,'create');
const mainForm=document.getElementById('bookingForm'),specialForm=document.getElementById('shSpecialForm');
document.addEventListener('adore:stylist-changed',()=>main.sync());
document.addEventListener('adore:staff-settings',()=>main.sync());
mainForm.addEventListener('reset',()=>setTimeout(()=>main.reset(),0));
specialForm.addEventListener('reset',()=>setTimeout(()=>special.reset(),0));
document.getElementById('shSpecialStylist').addEventListener('change',()=>special.sync());
new MutationObserver(()=>{if(!document.getElementById('shSpecialOverlay').classList.contains('hidden'))special.sync();}).observe(document.getElementById('shSpecialOverlay'),{attributes:true,attributeFilter:['class']});
const originalEdit=openEditModal;openEditModal=function(b){originalEdit(b);edit.reset(b);};
function validate(event,p){try{p.payload();}catch(e){event.preventDefault();event.stopImmediatePropagation();showToast(e.message);}}
mainForm.addEventListener('submit',e=>validate(e,main),true);
specialForm.addEventListener('submit',e=>validate(e,special),true);
document.getElementById('saveEdit').addEventListener('click',e=>validate(e,edit),true);
const originalFetch=ownerFetch;
ownerFetch=async function(input,options={}){
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  const method=String(options.method||'GET').toUpperCase();
  if(url.origin===location.origin&&typeof options.body==='string'){
    const p=method==='POST'&&url.pathname==='/bookings'?main:method==='PUT'&&/^\/bookings\/[^/]+$/.test(url.pathname)?edit:method==='POST'&&['/owner/special-bookings/direct','/owner/special-bookings'].includes(url.pathname)?special:null;
    if(p){const body=JSON.parse(options.body);const deposit=p.payload();if(deposit!==undefined)body.deposit=deposit;options={...options,body:JSON.stringify(body)};}
  }
  return originalFetch(input,options);
};
const label=b=>b.stylist!=='Sindy'?'':!b.deposit?'ยังไม่บันทึกมัดจำ':b.deposit.status==='none'?'ไม่เก็บมัดจำ':(b.deposit.status==='paid'?'มัดจำแล้ว ':'รอมัดจำ ')+money(b.deposit.amount_satang)+' บาท'+(b.deposit.has_slip?' · มีสลิป':'');
window.adoreDepositLabel=label;
document.addEventListener('adore:timeline-ready',e=>{
  for(const b of e.detail.rows){const text=label(b);if(!text)continue;const card=[...document.querySelectorAll('.booking-card')].find(c=>c.dataset.id===String(b.id));if(!card)continue;const tag=el('div',text);tag.className='deposit-tag';tag.dataset.status=b.deposit?.status||'unknown';card.querySelector('.card-sub')?.after(tag);}
});
document.addEventListener('adore:login-required',()=>{main.reset();special.reset();edit.reset();edit.box.hidden=true;document.querySelectorAll('.deposit-tag').forEach(x=>x.remove());});
})();
