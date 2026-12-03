(() => {
'use strict';
function minute(value) {
  const m=/^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(String(value??''));
  return m?Number(m[1])*60+Number(m[2]):null;
}
function clock(n) {
  return String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0')+(n>=1440?' (+1 วัน)':'');
}
function buildModel(rows,date,assistActive,staffPolicy) {
  const day=rows.filter(b=>b.date===date);
  const staff=['Bank','Sindy'];
  if(assistActive||day.some(b=>b.stylist==='Assist'))staff.push('Assist');
  const unknownStaff=[...new Set(day.map(b=>b.stylist).filter(s=>!staff.includes(s)))];
  staff.push(...unknownStaff);
  const columns=staff.map(name=>{
    const records=day.filter(b=>b.stylist===name).map(booking=>{
      const start=minute(booking.time);
      const raw=booking.duration_minutes;
      let duration=raw===null||raw===undefined||raw===''?NaN:Number(raw);
      if(Number.isInteger(duration)&&duration>0&&duration<=600&&staffPolicy&&name==='Bank'&&booking.gender==='female')duration=Math.max(120,duration);
      const valid=start!==null&&Number.isInteger(duration)&&duration>0&&duration<=600;
      return {booking,start,end:valid?start+duration:null};
    });
    const timed=records.filter(x=>x.end!==null).sort((a,b)=>a.start-b.start||a.end-b.end);
    const ends=[];
    for(const x of timed){
      let lane=ends.findIndex(end=>end<=x.start);
      if(lane<0)lane=ends.length;
      ends[lane]=x.end;
      x.lane=lane;
    }
    return {name,timed,untimed:records.filter(x=>x.end===null),lanes:Math.max(1,ends.length)};
  });
  const timed=columns.flatMap(c=>c.timed);
  const start=Math.max(0,Math.floor(Math.min(780,...timed.map(x=>x.start))/60)*60);
  const end=Math.ceil(Math.max(1320,...timed.map(x=>x.end))/60)*60;
  return {columns,start,end,count:day.length};
}
// Pure layout model, shared with the Node regression tests.
if (typeof document === 'undefined') {
  globalThis.adoreTimelineModel = {minute, clock, buildModel};
  return;
}
if (document.documentElement.dataset.staffOptions !== 'true') return;
const list = document.getElementById('list');
if (!list) return;
const element = (tag, className, value) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
};
const toolbar = element('div','tl-toolbar');
const heading = element('h2','tl-heading','รายการคิว');
const controls = element('div','tl-controls');
controls.setAttribute('role','group');
controls.setAttribute('aria-label','มุมมองรายการคิว');
const listButton = element('button','ghost tl-toggle','รายการคิว');
const timelineButton = element('button','ghost tl-toggle','Timeline');
for (const button of [listButton,timelineButton]) {button.type='button';button.setAttribute('aria-controls','list bookingTimeline');}
controls.append(listButton,timelineButton);
toolbar.append(heading,controls);
const panel = element('div','tl-panel');
panel.id='bookingTimeline';
panel.hidden=true;
list.before(toolbar,panel);
let mode='list', snapshot=null, status='idle', currentDate='';
function setMode(next) {
  mode=next;
  listButton.setAttribute('aria-pressed',String(mode==='list'));
  timelineButton.setAttribute('aria-pressed',String(mode==='timeline'));
  panel.hidden=mode!=='timeline';
  list.classList.toggle('tl-hide-bookings',mode==='timeline');
  if(mode==='timeline')render();
}
listButton.onclick=()=>setMode('list');
timelineButton.onclick=()=>setMode('timeline');
function bookingButton(item,staff,untimed=false) {
  const b=item.booking;
  const btn=element('button','tl-booking'+(untimed?' tl-untimed':''));
  btn.type='button';
  btn.dataset.staff=staff;
  btn.dataset.bookingId=String(b.id);
  const range=item.start===null?'ไม่ทราบเวลา':clock(item.start)+(item.end===null?' · ไม่ทราบระยะเวลา':'–'+clock(item.end));
  btn.append(element('span','tl-book-time',range),element('strong','tl-book-name',b.name||'ไม่ระบุชื่อ'),element('span','tl-book-service',b.service||'ไม่ระบุบริการ'));
  if(b.is_special===true||b.sindy_overlap_confirmed===true)btn.append(element('span','tl-book-tag',[b.is_special===true?'คิวพิเศษ':'',b.sindy_overlap_confirmed===true?'คิวซ้อนเดิม':''].filter(Boolean).join(' · ')));
  const depositLabel=window.adoreDepositLabel?.(b);if(depositLabel)btn.append(element('span','tl-book-tag',depositLabel));
  btn.setAttribute('aria-label',[staff,range,b.name,b.service,'จัดการคิว'].filter(Boolean).join(' · '));
  btn.onclick=()=>{
    if(snapshot?.date!==selectedDate||!loginOverlay.classList.contains('hidden'))return;
    const original=bookings.find(row=>String(row.id)===String(b.id)&&row.date===snapshot.date);
    if(original)openEditModal(original);
  };
  return btn;
}
function render() {
  const previousScroll=panel.querySelector('.tl-scroll')?.scrollLeft||0;
  const previousFocus=panel.contains(document.activeElement)?document.activeElement?.dataset?.bookingId:null;
  panel.replaceChildren();
  if(mode!=='timeline')return;
  if(status!=='ready'||!snapshot||snapshot.date!==selectedDate||!loginOverlay.classList.contains('hidden')){
    const msg=element('p','muted tl-message',status==='error'?'โหลดคิวไม่สำเร็จ กรุณาเลือกวันอีกครั้งหรือรีเฟรชหน้า':status==='idle'?'กรุณาเข้าสู่ระบบเพื่อดู Timeline':'กำลังโหลดคิวของวันที่เลือก…');
    msg.setAttribute('role','status');panel.append(msg);return;
  }
  const model=buildModel(snapshot.rows,snapshot.date,snapshot.assistActive,document.documentElement.dataset.staffPolicy==='true');
  panel.append(element('p','tl-date',formatDisplayDate(snapshot.date)+' · '+model.count+' คิว'));
  panel.append(element('p','muted tl-help','แสดงช่วงเวลาที่ระบบกันไว้ตามข้อมูลคิว ไม่ใช่การยืนยันเวลาว่าง · แตะคิวเพื่อจัดการ · สถานะเปิด–ปิดแสดงในรายการด้านล่าง'));
  if(!model.count)panel.append(element('p','muted tl-message','ไม่มีคิวในวันที่เลือก'));
  const scroll=element('div','tl-scroll');
  scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','ตารางคิวตามเวลา เลื่อนแนวนอนได้');
  const grid=element('div','tl-grid');
  const widths=model.columns.map(c=>Math.max(150,c.lanes*124));
  grid.style.gridTemplateColumns='60px '+widths.map(w=>'minmax('+w+'px,1fr)').join(' ');
  grid.style.minWidth=(60+widths.reduce((a,b)=>a+b,0)+5*widths.length)+'px';
  grid.append(element('div','tl-axis-head','เวลา'));
  for(const col of model.columns){
    const title=element('div','tl-staff-head',String(col.name||'ไม่ระบุช่าง'));
    if(col.name==='Assist'&&!snapshot.assistActive)title.append(element('small','muted','พักรับคิวใหม่'));
    grid.append(title);
  }
  const pixels=2;
  const height=(model.end-model.start)*pixels;
  const axis=element('div','tl-axis');axis.style.height=height+'px';
  for(let m=model.start;m<=model.end;m+=60){
    const label=element('span','tl-hour',clock(m));label.style.top=(m-model.start)*pixels+'px';axis.append(label);
  }
  grid.append(axis);
  for(const col of model.columns){
    const track=element('div','tl-track');track.style.height=height+'px';
    for(let m=model.start;m<model.end;m+=60){
      const line=element('span','tl-line');line.style.top=(m-model.start)*pixels+'px';track.append(line);
    }
    for(const item of col.timed){
      const btn=bookingButton(item,col.name);
      btn.style.top=(item.start-model.start)*pixels+'px';
      btn.style.height=(item.end-item.start)*pixels+'px';
      btn.style.left=(item.lane/col.lanes*100)+'%';
      btn.style.width=(100/col.lanes)+'%';
      track.append(btn);
    }
    grid.append(track);
  }
  scroll.append(grid);panel.append(scroll);
  for(const col of model.columns){
    if(!col.untimed.length)continue;
    const group=element('div','tl-unknown');
    group.append(element('h3','tl-heading',col.name+' · คิวที่ไม่ทราบช่วงเวลาครบถ้วน'));
    for(const item of col.untimed)group.append(bookingButton(item,col.name,true));
    panel.append(group);
  }
  scroll.scrollLeft=previousScroll;
  if(previousFocus!==null&&previousFocus!==undefined){
    const target=[...panel.querySelectorAll('[data-booking-id]')].find(node=>node.dataset.bookingId===previousFocus);
    target?.focus({preventScroll:true});
  }
}
document.addEventListener('adore:timeline-loading',event=>{
  currentDate=event.detail.date;
  // Polling the same date must not destroy the current timeline or keyboard focus.
  if(status==='ready'&&snapshot?.date===currentDate)return;
  snapshot=null;status='loading';if(mode==='timeline')render();
});
document.addEventListener('adore:timeline-ready',event=>{
  if(event.detail.date!==selectedDate||event.detail.date!==currentDate)return;
  const next={...event.detail,rows:event.detail.rows.slice()};
  const unchanged=status==='ready'&&snapshot?.date===next.date&&snapshot.assistActive===next.assistActive&&JSON.stringify(snapshot.rows)===JSON.stringify(next.rows);
  snapshot=next;status='ready';if(mode==='timeline'&&!unchanged)render();
});
document.addEventListener('adore:timeline-error',event=>{
  if(event.detail.date!==selectedDate)return;
  snapshot=null;status='error';if(mode==='timeline')render();
});
document.addEventListener('adore:login-required',()=>{
  snapshot=null;status='idle';currentDate='';panel.replaceChildren();setMode('list');
});
setMode('list');
})();
