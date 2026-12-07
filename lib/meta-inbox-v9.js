// V9: read-only Meta inbox, session-bound OAuth and minimized shared notification storage.
import {randomBytes,createHmac,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
const scopes=['pages_show_list','pages_read_engagement','pages_manage_metadata','pages_messaging','instagram_basic','instagram_manage_messages'];
const maxAge=10*60*1000;
const intent=/(จอง|นัด|คิว|ว่างไหม|ว่างมั้ย|ตัดผม|ทำสี|ยืดผม|ทรีตเมนต์|booking|appointment|available)/i;
const cancellation=/(ยกเลิก(?:คิว|นัด|จอง)|ไม่ไปแล้ว|ไม่จองแล้ว|cancel(?:led|ed)?(?:\s+(?:my|the|appointment|booking))?)/i;
const day=(value)=>{const d=new Date(value+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;};
// Resolve relative dates against the actual message timestamp in Bangkok, never scan time.
const thaiMonths=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const thaiAbbr=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const thaiDigits=s=>s.replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-0x0e50));
const iso=(y,m,d)=>[String(y).padStart(4,'0'),String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
const bangkokDate=at=>new Date(Date.parse(at)+7*3600000).toISOString().slice(0,10);
function datesInMessage(m){
 const text=thaiDigits(m.message),base=bangkokDate(m.created_time),dates=new Set();
 const add=d=>{if(day(d))dates.add(d);};
 for(const x of text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g))add(x[1]);
 // Full dates only, no guessing a missing year or ambiguous numeric date order.
 const monthPattern=[...thaiMonths,...thaiAbbr].map(x=>x.replace(/\./g,'\\.'));
 const re=new RegExp('(?:^|[^\\d])(\\d{1,2})\\s*('+monthPattern.join('|')+')\\s*(?:พ\\.?ศ\\.?\\s*|ค\\.?ศ\\.?\\s*)?(20\\d{2}|25\\d{2})(?!\\d)','g');
 for(const x of text.matchAll(re)){const i=thaiMonths.indexOf(x[2]),month=i>=0?i+1:thaiAbbr.indexOf(x[2])+1;const year=Number(x[3]);add(iso(year>=2500?year-543:year,month,Number(x[1])));}
 // Unambiguous relative date words only; keep ranges/alternatives for review.
 for(const x of text.matchAll(/วันมะรืน|มะรืน|พรุ่งนี้|วันนี้/g)){
  const delta=x[0].includes('มะรืน')?2:x[0]==='พรุ่งนี้'?1:0;
  add(new Date(Date.parse(base+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10));
 }
 return [...dates];
}
function timesInMessage(m){
 const text=thaiDigits(m.message),times=new Set();
 const add=(h,min=0)=>{if(h>=0&&h<=23&&min>=0&&min<=59)times.add(String(h).padStart(2,'0')+':'+String(min).padStart(2,'0'));};
 for(const x of text.matchAll(/(?:^|[^\d])([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/g))add(Number(x[1]),Number(x[2]));
 for(const x of text.matchAll(/(?:^|[^\d])([01]?\d|2[0-3])\s*(?:โมง|นาฬิกา)(?:\s*(ครึ่ง|[0-5]?\d)\s*(?:นาที)?)?/g)){
  // 1–12 without AM/PM is ambiguous, do not guess.
  const h=Number(x[1]);if(h>=13)add(h,x[2]==='ครึ่ง'?30:Number(x[2]||0));
 }
 for(const x of text.matchAll(/บ่าย\s*([1-5])(?!\d)\s*(?:โมง)?(?:\s*(ครึ่ง|[0-5]?\d)(?!\d)\s*(?:นาที)?)?(?![:.\d])/g))add(12+Number(x[1]),x[2]==='ครึ่ง'?30:Number(x[2]||0));
 return [...times];
}
export function extractCandidate(messages,accountIds,channel,conversationId,now=Date.now()){
 const ordered=(Array.isArray(messages)?messages:[]).filter(m=>typeof m.message==='string'&&m.message.trim()&&Number.isFinite(Date.parse(m.created_time))).sort((a,b)=>Date.parse(a.created_time)-Date.parse(b.created_time));
 const customer=ordered.filter(m=>m.from?.id&&!accountIds.has(String(m.from.id)));
 if(!customer.length)return null;
 const latest=customer.at(-1), age=now-Date.parse(latest.created_time);
 if(age<0||age>30*86400000)return null;
 // Only customer messages are used for suggested fields. Never label a request as a confirmed booking.
 const recent=customer.filter(m=>Date.parse(latest.created_time)-Date.parse(m.created_time)<=72*3600000).slice(-8);
 const text=recent.map(m=>m.message.slice(0,1500)).join('\n');
 if(!intent.test(text)||cancellation.test(latest.message))return null;
 const dates=[...new Set(recent.flatMap(datesInMessage))];
 const times=[...new Set(recent.flatMap(timesInMessage))];
 const phones=[...new Set([...text.matchAll(/(?:^|[^\d])((?:\+66|0)[689]\d(?:[ -]?\d){7})(?!\d)/g)].map(m=>m[1].replace(/[ -]/g,'').replace(/^\+66/,'0')))];
 const staff=[...new Set([...text.matchAll(/(?:\bBank\b|แบงค์|แบงก์|\bSindy\b|ซินดี้|ซินดี้)/gi)].map(m=>/bank|แบง/i.test(m[0])?'Bank':'Sindy'))];
 const services=[...new Set([...text.matchAll(/ตัดผมชาย|ตัดผมหญิง|ทำสี|ยืดผม|ทรีตเมนต์/g)].map(m=>m[0]))];
 const explicitNames=[...new Set([...text.matchAll(/(?:^|\n)ชื่อ\s*[:：]?\s*([^\n]{1,60})/g)].map(m=>m[1].trim()).filter(Boolean))];
 const name=explicitNames.length===1?explicitNames[0]:'';
 return {conversation_id:String(conversationId),revision:createHash('sha256').update(String(latest.id||latest.created_time)+'\0'+latest.message).digest('hex'),channel,display_name:String(latest.from.name||latest.from.username||'ลูกค้า').slice(0,100),
  updated_at:latest.created_time,needs_review:true,possible_reply:ordered.at(-1)?.from?.id&&accountIds.has(String(ordered.at(-1).from.id)),
  suggested:{name,phone:phones.length===1?phones[0]:'',date:dates.length===1?dates[0]:'',time:times.length===1?times[0]:'',stylist:staff.length===1?staff[0]:'',service:services.length===1?services[0]:''},
  excerpt:recent.slice(-3).map(m=>({text:m.message.slice(0,500),at:m.created_time})), ambiguous:dates.length>1||times.length>1||phones.length>1||staff.length>1||services.length>1};
}
export function metaSettings(env,appUrl){
 const version=env.META_GRAPH_VERSION||'v27.0';
 const id=env.META_APP_ID||'',secret=env.META_APP_SECRET||'',pageId=env.META_PAGE_ID||'',configId=env.META_LOGIN_CONFIG_ID||'',encryptionKey=env.META_INBOX_KEY||'';
 return {enabled:env.OWNER_META_INBOX==='true',configured:/^\d+$/.test(id)&&secret.length>=16&&/^\d+$/.test(pageId)&&/^v\d+\.\d+$/.test(version)&&(!configId||/^\d+$/.test(configId))&&/^[0-9a-f]{64}$/i.test(encryptionKey)&&appUrl.protocol==='https:',
  id,secret,pageId,configId,version,encryptionKey,redirect:new URL('/owner/meta-inbox/callback',appUrl).href};
}
export function makeMetaInbox({settings,store,fetcher=fetch,clock=Date.now,random=()=>randomBytes(32).toString('hex')}){
 const states=new Map();
 const encryption=()=>Buffer.from(settings.encryptionKey,'hex');
 function seal(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryption(),iv);cipher.setAAD(Buffer.from('adore-meta-v9'));const body=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),body].map(b=>b.toString('base64url')).join('.');}
 function unseal(value){const [iv,tag,body]=value.split('.').map(x=>Buffer.from(x,'base64url'));const cipher=createDecipheriv('aes-256-gcm',encryption(),iv);cipher.setAAD(Buffer.from('adore-meta-v9'));cipher.setAuthTag(tag);return JSON.parse(Buffer.concat([cipher.update(body),cipher.final()]).toString('utf8'));}
 const fail=(status,message)=>Object.assign(new Error(message),{status});
 const clean=()=>{const now=clock();for(const [key,row] of states)if(row.expires<=now)states.delete(key);};
 const ensure=()=>{if(!settings.enabled||!settings.configured)throw fail(503,'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Meta');};
 async function graph(path,params={},token=''){
  const url=new URL('https://graph.facebook.com/'+settings.version+'/'+path);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
  if(token)url.searchParams.set('appsecret_proof',createHmac('sha256',settings.secret).update(token).digest('hex'));
  let response,data;
  try{response=await fetcher(url,{headers:token?{Authorization:'Bearer '+token}:{},redirect:'error',signal:AbortSignal.timeout(12000)});data=await response.json();}catch{throw fail(502,'ไม่สามารถติดต่อ Meta ได้');}
  if(!response.ok||data.error)throw fail(data?.error?.code===190?401:502,data?.error?.code===190?'สิทธิ์ Meta หมดอายุ กรุณาเชื่อมต่อใหม่':'Meta ไม่อนุญาตให้ดึงข้อมูลหรือบริการไม่พร้อม');
  return data;
 }
 function start(session){
  ensure();clean();if(!session)throw fail(401,'กรุณาเข้าสู่ระบบเจ้าของร้าน');
  for(const [key,row] of states)if(row.session===session)states.delete(key);
  if(states.size>=100)throw fail(429,'มีการเชื่อมต่อพร้อมกันมากเกินไป');
  const state=random();states.set(state,{session,expires:clock()+maxAge,code:null});
  const url=new URL('https://www.facebook.com/'+settings.version+'/dialog/oauth');
  for(const [k,v] of Object.entries({client_id:settings.id,redirect_uri:settings.redirect,response_type:'code',state,...(settings.configId?{config_id:settings.configId,override_default_response_type:'true'}:{scope:scopes.join(',')})}))url.searchParams.set(k,v);
  return {url:url.href};
 }
 function callback(query){
  clean();const row=typeof query.state==='string'?states.get(query.state):null;
  if(!row||row.code||row.denied||row.exchanging)return false;
  if(query.error){row.denied=true;return false;}
  if(typeof query.code!=='string'||!query.code||query.code.length>4096)return false;
  row.code=query.code;return true;
 }
 async function finish(session){
  ensure();clean();
  const entry=[...states.entries()].find(([,row])=>row.session===session);
  if(!entry)return status();
  const [key,row]=entry;
  if(row.denied){states.delete(key);throw fail(400,'ไม่ได้รับสิทธิ์จาก Meta');}
  if(!row.code||row.exchanging)return {...await status(),pending:true};
  row.exchanging=true;
  try{
   const exchanged=await graph('oauth/access_token',{client_id:settings.id,client_secret:settings.secret,redirect_uri:settings.redirect,code:row.code});
   if(typeof exchanged.access_token!=='string')throw fail(502,'ไม่พบสิทธิ์ที่ได้รับจาก Meta');
   const extended=await graph('oauth/access_token',{grant_type:'fb_exchange_token',client_id:settings.id,client_secret:settings.secret,fb_exchange_token:exchanged.access_token});
   if(typeof extended.access_token!=='string')throw fail(502,'Meta ไม่ได้ออกสิทธิ์ระยะยาว');
   const pages=await graph('me/accounts',{fields:'id,name,access_token,tasks,instagram_business_account{id,username}',limit:100},extended.access_token);
   const page=(pages.data||[]).find(x=>String(x.id)===settings.pageId&&typeof x.access_token==='string'&&Array.isArray(x.tasks)&&x.tasks.includes('MESSAGING'));
   if(!page)throw fail(403,'ไม่พบเพจร้านที่ได้รับสิทธิ์จัดการข้อความ');
   clean();if(!states.has(key))throw fail(400,'คำขอเชื่อมต่อหมดอายุ');
   const info=await graph('debug_token',{input_token:page.access_token},settings.id+'|'+settings.secret);
   const tokenInfo=info.data;
   if(!tokenInfo?.is_valid||String(tokenInfo.app_id)!==settings.id)throw fail(403,'Meta ไม่ยืนยันสิทธิ์ของเพจนี้');
   const dates=[tokenInfo.expires_at,tokenInfo.data_access_expires_at].filter(v=>Number(v)>0).map(v=>Number(v)*1000);
   const expires=Math.min(clock()+60*86400000,...dates);
   if(expires<=clock())throw fail(403,'สิทธิ์ Meta หมดอายุ');
   const connection={pageId:String(page.id),igId:page.instagram_business_account?.id?String(page.instagram_business_account.id):null,token:page.access_token};
   const result=await store('connect',{encrypted:seal(connection),page_id:connection.pageId,page_name:String(page.name||'Facebook Page'),instagram_name:page.instagram_business_account?.username||null,expires_at:new Date(expires).toISOString()});
   if(result.status!==200)throw fail(409,'ร้านเชื่อมต่อ Meta แล้ว กรุณาโหลดสถานะล่าสุด');
   return status();
  }catch(error){if(error.status===401)throw fail(409,'สิทธิ์ Meta ไม่สมบูรณ์ กรุณาเชื่อมต่อใหม่');throw error;}finally{states.delete(key);}
 }
 async function status(){const data=await store('status',{});return {configured:settings.configured,...data};}
 async function disconnect(){await store('disconnect',{});states.clear();return {connected:false};}
 async function scan(){
  ensure();const claim=await store('claim',{});if(claim.status===409)return;if(claim.status!==200)return;
  let c;try{c=unseal(claim.encrypted);}catch{await store('invalidate',{generation:claim.generation});return;}
  const rows=[],warnings=[];const accounts=new Set([c.pageId,...(c.igId?[c.igId]:[])]);
  for(const channel of ['messenger',...(c.igId?['instagram']:[])]){
   try{
    const result=await graph(c.pageId+'/conversations',{platform:channel,fields:'id,updated_time,messages.limit(20){id,message,from,created_time}',limit:20},c.token);
    if(!Array.isArray(result.data))throw fail(502,'ข้อมูลการสนทนาไม่สมบูรณ์');
    for(const thread of result.data.slice(0,20)){
     if(!thread.id||!thread.messages||!Array.isArray(thread.messages.data))continue;
     const candidate=extractCandidate(thread.messages.data,accounts,channel,thread.id,clock());if(candidate)rows.push(candidate);
    }
    if(result.paging?.next)warnings.push(channel+': แสดงเฉพาะ 20 บทสนทนาล่าสุด');
   }catch(error){if(error.status===401){await store('invalidate',{generation:claim.generation});return;}warnings.push(channel+': อ่านข้อความไม่ได้');}
  }
  await store('publish',{generation:claim.generation,lease:claim.lease,candidates:rows,warnings});
 }
 async function candidates(){const data=await store('list',{});if(data.status!==200)throw fail(409,'กรุณาเชื่อมต่อ Meta ใหม่');return {...data,limit:'30 วันล่าสุด / 20 บทสนทนาต่อช่องทาง / 20 ข้อความต่อบทสนทนา'};}
 return {start,callback,finish,status,disconnect,scan,candidates};
}
