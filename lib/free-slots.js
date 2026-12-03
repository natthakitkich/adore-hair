// Read-only normal-slot search. Dates and wall-clock time are evaluated in Bangkok.
export const OPEN_START=13*60, LAST_START=22*60, STEP=30;
const DAY=86400000;
export function validSearchDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const t=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value;
}
export function addDays(date,n){return new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);}
export function bangkokNow(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,minute:Number(p.hour)*60+Number(p.minute)+Number(p.second)/60};
}
export function normalizeSearch(query, now=new Date(), assistActive=false){
 const current=bangkokNow(now);
 const staff=query.staff;
 if(!['Bank','Sindy',...(assistActive?['Assist']:[])].includes(staff))throw Error('กรุณาเลือกช่างที่เปิดรับคิว');
 const gender=staff==='Bank'?query.gender:null;
 if(staff==='Bank'&&!['male','female'].includes(gender))throw Error('กรุณาเลือกเพศสำหรับช่าง Bank');
 const start=query.start??current.date;
 if(!validSearchDate(start)||start<current.date||start>addDays(current.date,365))throw Error('เลือกวันเริ่มค้นหาตั้งแต่วันนี้ถึง 365 วันข้างหน้า');
 if(!['7','14','30'].includes(String(query.days??'7')))throw Error('ช่วงค้นหาไม่ถูกต้อง');
 const days=Number(query.days??7);
 return {staff,gender,start,end:addDays(start,days-1),days,duration:staff==='Bank'&&gender==='female'?120:60,current};
}
function absolute(date,minute){return Date.parse(date+'T00:00:00Z')/60000+minute;}
function minuteOf(time){
 const m=/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?$/.exec(String(time));
 if(!m)throw Error('Invalid existing booking time');
 return Number(m[1])*60+Number(m[2])+Number(m[3]||0)/60;
}
function validDay(date){if(!validSearchDate(date))throw Error('Invalid schedule date');return date;}
export function findSlots(search,{bookings,closedDays,rules}){
 const closed=new Set(closedDays.map(x=>validDay(x.date)));
 const busy=[];
 for(const b of bookings){
  if(b.stylist!==search.staff)continue;
  const duration=Number(b.duration_minutes);
  if(!Number.isInteger(duration)||duration<30||duration>600)throw Error('Invalid existing booking duration');
  const start=absolute(validDay(b.date),minuteOf(b.time));
  busy.push([start,start+(b.stylist==='Bank'&&b.gender==='female'?Math.max(120,duration):duration)]);
 }
 for(const r of rules){
  if(r.stylist!==search.staff||r.kind!=='closed')continue;
  const a=Number(r.start_min),b=Number(r.end_min);
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b>1440||a>=b)throw Error('Invalid closure');
  busy.push([absolute(validDay(r.date),a),absolute(r.date,b)]);
 }
 const result=[];
 for(let i=0;i<search.days;i++){
  const date=addDays(search.start,i);
  if(closed.has(date))continue;
  const times=[];
  for(let m=OPEN_START;m<=LAST_START;m+=STEP){
   if(date===search.current.date&&m<search.current.minute)continue;
   const start=absolute(date,m),end=start+search.duration;
   if(!busy.some(([a,b])=>start<b&&end>a))times.push(String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+':00');
  }
  if(times.length)result.push({date,times});
 }
 return {staff:search.staff,gender:search.gender,duration:search.duration,start:search.start,end:search.end,days:result};
}
