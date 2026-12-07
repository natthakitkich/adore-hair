// V9 pilot: read-only Meta inbox, session-bound OAuth, no message persistence.
import {randomBytes,createHmac} from 'node:crypto';
const scopes=['pages_show_list','pages_read_engagement','pages_manage_metadata','pages_messaging','instagram_basic','instagram_manage_messages'];
const maxAge=10*60*1000;
const intent=/(จอง|นัด|คิว|ว่างไหม|ว่างมั้ย|ตัดผม|ทำสี|ยืดผม|ทรีตเมนต์|booking|appointment|available)/i;
const cancellation=/(ยกเลิก(?:คิว|นัด|จอง)|ไม่ไปแล้ว|ไม่จองแล้ว|cancel(?:led|ed)?(?:\s+(?:my|the|appointment|booking))?)/i;
const day=(value)=>{const d=new Date(value+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;};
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
 const dates=[...new Set([...text.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map(m=>m[1]).filter(day))];
 const times=[...new Set([...text.matchAll(/(?:^|[^\d])([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/g)].map(m=>m[1].padStart(2,'0')+':'+m[2]))];
 const phones=[...new Set([...text.matchAll(/(?:^|[^\d])((?:\+66|0)[689]\d(?:[ -]?\d){7})(?!\d)/g)].map(m=>m[1].replace(/[ -]/g,'').replace(/^\+66/,'0')))];
 const staff=[...new Set([...text.matchAll(/(?:\bBank\b|แบงค์|แบงก์|\bSindy\b|ซินดี้|ซินดี้)/gi)].map(m=>/bank|แบง/i.test(m[0])?'Bank':'Sindy'))];
 const services=[...new Set([...text.matchAll(/ตัดผมชาย|ตัดผมหญิง|ทำสี|ยืดผม|ทรีตเมนต์/g)].map(m=>m[0]))];
 const explicitNames=[...new Set([...text.matchAll(/(?:^|\n)ชื่อ\s*[:：]?\s*([^\n]{1,60})/g)].map(m=>m[1].trim()).filter(Boolean))];
 const name=explicitNames.length===1?explicitNames[0]:'';
 return {conversation_id:String(conversationId),channel,display_name:String(latest.from.name||latest.from.username||'ลูกค้า').slice(0,100),
  updated_at:latest.created_time,needs_review:true,possible_reply:ordered.at(-1)?.from?.id&&accountIds.has(String(ordered.at(-1).from.id)),
  suggested:{name,phone:phones.length===1?phones[0]:'',date:dates.length===1?dates[0]:'',time:times.length===1?times[0]:'',stylist:staff.length===1?staff[0]:'',service:services.length===1?services[0]:''},
  excerpt:recent.slice(-3).map(m=>({text:m.message.slice(0,500),at:m.created_time})), ambiguous:dates.length>1||times.length>1||phones.length>1||staff.length>1||services.length>1};
}
export function metaSettings(env,appUrl){
 const version=env.META_GRAPH_VERSION||'v27.0';
 const id=env.META_APP_ID||'',secret=env.META_APP_SECRET||'',pageId=env.META_PAGE_ID||'',configId=env.META_LOGIN_CONFIG_ID||'';
 return {enabled:env.OWNER_META_INBOX==='true',configured:/^\d+$/.test(id)&&secret.length>=16&&/^\d+$/.test(pageId)&&/^v\d+\.\d+$/.test(version)&&(!configId||/^\d+$/.test(configId))&&appUrl.protocol==='https:',
  id,secret,pageId,configId,version,redirect:new URL('/owner/meta-inbox/callback',appUrl).href};
}
export function makeMetaInbox({settings,fetcher=fetch,clock=Date.now,random=()=>randomBytes(32).toString('hex')}){
 const states=new Map(),connections=new Map();
 const fail=(status,message)=>Object.assign(new Error(message),{status});
 const clean=()=>{const now=clock();for(const [key,row] of states)if(row.expires<=now)states.delete(key);for(const [key,row] of connections)if(row.expires<=now)connections.delete(key);};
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
  if(!entry)return status(session);
  const [key,row]=entry;
  if(row.denied){states.delete(key);throw fail(400,'ไม่ได้รับสิทธิ์จาก Meta');}
  if(!row.code||row.exchanging)return {...status(session),pending:true};
  row.exchanging=true;
  try{
   const exchanged=await graph('oauth/access_token',{client_id:settings.id,client_secret:settings.secret,redirect_uri:settings.redirect,code:row.code});
   if(typeof exchanged.access_token!=='string')throw fail(502,'ไม่พบสิทธิ์ที่ได้รับจาก Meta');
   const pages=await graph('me/accounts',{fields:'id,name,access_token,tasks,instagram_business_account{id,username}',limit:100},exchanged.access_token);
   const page=(pages.data||[]).find(x=>String(x.id)===settings.pageId&&typeof x.access_token==='string'&&Array.isArray(x.tasks)&&x.tasks.includes('MESSAGING'));
   if(!page)throw fail(403,'ไม่พบเพจร้านที่ได้รับสิทธิ์จัดการข้อความ');
   clean();if(!states.has(key))throw fail(400,'คำขอเชื่อมต่อหมดอายุ');
   connections.set(session,{pageId:String(page.id),name:String(page.name||'Facebook Page'),igId:page.instagram_business_account?.id?String(page.instagram_business_account.id):null,igName:page.instagram_business_account?.username||null,token:page.access_token,expires:clock()+8*3600000});
   return status(session);
  }catch(error){if(error.status===401)throw fail(409,'สิทธิ์ Meta ไม่สมบูรณ์ กรุณาเชื่อมต่อใหม่');throw error;}finally{states.delete(key);}
 }
 function status(session){clean();const c=connections.get(session);return {configured:settings.configured,connected:!!c,page:c?.name||null,instagram:c?.igName||null,expires_at:c?new Date(c.expires).toISOString():null};}
 function disconnect(session){connections.delete(session);for(const [k,v] of states)if(v.session===session)states.delete(k);return {connected:false};}
 async function candidates(session){
  ensure();clean();const c=connections.get(session);if(!c)throw fail(409,'กรุณาเชื่อมต่อ Meta ก่อน');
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
   }catch(error){if(error.status===401){disconnect(session);throw fail(409,'สิทธิ์ Meta หมดอายุ กรุณาเชื่อมต่อใหม่');}warnings.push(channel+': อ่านข้อความไม่ได้');}
  }
  return {candidates:rows.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at)),warnings,limit:'30 วันล่าสุด / 20 บทสนทนาต่อช่องทาง / 20 ข้อความต่อบทสนทนา'};
 }
 return {start,callback,finish,status,disconnect,candidates};
}
