import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
const minute = value => {
  const [h, m] = String(value).split(':').map(Number);
  return h * 60 + m;
};
const overlap = (a,b) => a.date === b.date && a.stylist === b.stylist &&
  minute(a.time) < minute(b.time) + Number(b.duration_minutes || 60) &&
  minute(b.time) < minute(a.time) + Number(a.duration_minutes || 60);

export async function startFixture(v3=false) {
  const date = today();
  const bookings = [{id:1,date,time:'15:00:00',stylist:'Bank',name:'Fixture Existing',phone:'',gender:'male',service:'ตัดผมชาย',note:'',duration_minutes:60,is_special:false}];
  const pending = v3 ? [] : [{id:'fixture-pending',date,time:'17:00:00',stylist:'Bank',status:'pending',duration_minutes:60,customer_name:'Fixture Pending',phone:''}];
  const closed = [];
  const rules = [];
  const requests = [];
  let nextId = 2;
  let assistActive=false;
  let pinFailures = 0;
  const sessions = new Map();
  const server = createServer(async (req,res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const name = url.pathname.replace('/rest/v1/','');
    requests.push({method:req.method,path:url.pathname});
    const send = (value,status=200) => {
      res.writeHead(status,{'Content-Type':'application/json','Content-Range':'0-0/*'});
      res.end(JSON.stringify(value));
    };
    const fail = message => send({code:'P0001',message,details:null,hint:null},409);
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks).toString();
      const body = raw ? JSON.parse(raw) : {};
      if(name==='rpc/adore_booking_audit_list_v1'){
        const rows=Array.from({length:51},(_,i)=>({id:String(51-i),booking_id:String(100+i),event_at:new Date().toISOString(),action:i===0?'UPDATE':'INSERT',booking_date:date,booking_time:'13:00:00',stylist:'Bank',changed_fields:i===0?['time','name']:[]}));
        const page=rows.filter(r=>body.p_before_id==null||BigInt(r.id)<BigInt(body.p_before_id)).slice(0,body.p_limit);
        return send({events:page,next_cursor:page.length===body.p_limit?page.at(-1).id:null});
      }
      if(name==='rpc/adore_owner_session_v1'){
        const {p_action:a,p_key:k,p_label:label,p_id:id}=body;
        if(a==='create'){sessions.set(k,{id:randomUUID(),label,issued_at:new Date().toISOString(),expires_at:new Date(Date.now()+30*86400000).toISOString()});return send({status:200});}
        if(!sessions.has(k))return send({status:401});
        if(a==='list')return send({status:200,devices:[...sessions].map(([key,v])=>({...v,current:key===k}))});
        if(a==='logout')sessions.delete(k);
        if(a==='revoke')for(const [key,v] of sessions)if(v.id===id)sessions.delete(key);
        if(a==='revoke_all')sessions.clear();
        return send({status:200});
      }
      if(name==='rpc/adore_pin_attempt_v1'){
        requests[requests.length-1].pinClient=body.p_client;
        if(pinFailures>=5)return send({status:429,retry_after:900});
        if(body.p_matches===true)return send({status:200});
        pinFailures++;return send({status:401});
      }
      if(v3 && ['online_requests','booking_legacy','public_closed_days','rpc/adore_command','rpc/adore_owner_command','rpc/adore_direct_special_v1'].includes(name))
        return send({message:'Retired table or RPC accessed in v3 mode'},500);
      if(name==='rpc/adore_calendar_counts_v3'){
        const counts={};for(const row of bookings)counts[row.date]=(counts[row.date]||0)+1;return send(counts);
      }
      if (name === 'rpc/adore_direct_special_v1' || name === 'rpc/adore_direct_special_v3') {
        const p=body.p;
        if(minute(p.time)+p.duration_minutes>1440)return send({status:400,error:'Invalid time'});
        if(closed.some(r=>r.date===p.date))return send({status:403,error:'Shop closed'});
        const block=rules.find(r=>r.date===p.date&&r.stylist===p.stylist&&r.kind==='closed'&&minute(p.time)>=r.start_min&&minute(p.time)<r.end_min);
        if(block)return send({status:409,error:'Stylist blocked',code:'STYLIST_BLOCKED',block});
        if([...bookings,...pending].some(r=>overlap(r,p)))return send({status:409,error:'Booking conflict',code:'BOOKING_CONFLICT'});
        const row={...p,id:nextId++,is_special:true};bookings.push(row);
        return send({status:201,booking:row});
      }
      if (name === 'rpc/adore_owner_command' || name === 'rpc/adore_command' || name === 'rpc/adore_owner_command_v3' || name === 'rpc/adore_owner_command_v4' || name === 'rpc/adore_owner_command_v5') {
        const {p_action:action,p} = body;
        const staffOptions=name==='rpc/adore_owner_command_v5';
        const staffPolicy=staffOptions||name==='rpc/adore_owner_command_v4';
        if(staffOptions&&action==='staff_settings_get')return send({assist_active:assistActive});
        if(staffOptions&&action==='staff_settings_set'){assistActive=p.assist_active;return send({assist_active:assistActive});}
        if (action === 'hours_list') return send({shop_closed:closed.some(r=>r.date===p.date),rules:rules.filter(r=>r.date===p.date)});
        if (action === 'close') { if(!closed.some(r=>r.date===p.date)) closed.push({date:p.date}); return send({success:true}); }
        if (action === 'open') { const i=closed.findIndex(r=>r.date===p.date);if(i>=0)closed.splice(i,1);return send({success:true}); }
        if (action === 'hours_preview') return send({affected:[],confirm_token:'fixture-confirmation'});
        if (action === 'hours_add') {rules.push({...p,id:'fixture-rule-'+rules.length});return send({success:true});}
        if (action === 'booking_create' || action === 'special_booking_create' || action === 'booking_update' || action === 'direct_special_create') {
          if(closed.some(r=>r.date===p.date))return fail('Shop closed');
          if(staffOptions&&p.stylist==='Assist'&&!assistActive){const old=bookings.find(r=>String(r.id)===String(p.id));if(!old||old.date!==p.date||old.time!==p.time)return fail('Assist inactive');}
          if(staffOptions&&p.stylist==='Bank'){const old=bookings.find(r=>String(r.id)===String(p.id));p.service=old&&old.gender===p.gender?old.service:p.gender==='male'?'ตัดผมชาย':'ตัดผมหญิง';}
          if(staffPolicy && p.stylist==='Bank')p.duration_minutes=p.gender==='female'?120:60;
          if(staffPolicy && p.stylist==='Sindy')p.duration_minutes=60;
          const conflicts=[...bookings,...pending].filter(r=>String(r.id)!==String(p.id)&&overlap(r,p));
          if(conflicts.length){
            if(!staffPolicy||p.stylist!=='Sindy'||conflicts.some(r=>r.time===p.time))return fail('Booking conflict');
            if(p.overlap_token!=='a'.repeat(32))return send({code:'P0409',message:'Overlap',details:'a'.repeat(32)},409);
            p.sindy_overlap_confirmed=true;
          }
          if(rules.some(r=>r.date===p.date&&r.stylist===p.stylist&&r.kind==='closed'&&minute(p.time)>=r.start_min&&minute(p.time)<r.end_min))return fail('Stylist blocked');
          if(action==='booking_update'){
            const i=bookings.findIndex(r=>String(r.id)===String(p.id));if(i<0)return fail('Not found');
            bookings[i]={...bookings[i],...p,id:bookings[i].id};return send({success:true});
          }
          const row={...p,id:nextId++,is_special:action==='special_booking_create'||action==='direct_special_create'};
          bookings.push(row);return send(staffPolicy?row:{success:true,id:row.id});
        }
        if(action==='booking_delete'){
          const i=bookings.findIndex(r=>String(r.id)===String(p.id));if(i>=0)bookings.splice(i,1);
          return send({success:true});
        }
        return send({message:'Unexpected RPC '+action},500);
      }
      const table = {bookings,online_requests:pending,closed_days:closed,adore_special_hours:rules,public_closed_days:[]}[name];
      if(!table)return send({message:'Unexpected fixture endpoint '+name},500);
      if(req.method==='POST'&&name==='bookings'){
        const row={...body,id:nextId++};bookings.push(row);
        return send(String(req.headers.accept).includes('object+json')?row:[row],201);
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return send({message:'Unexpected method'},500);
      let rows=table.slice();
      for(const [k,v] of url.searchParams)if(v.startsWith('eq.'))rows=rows.filter(r=>String(r[k])===v.slice(3));
      const order=url.searchParams.get('order')?.split('.')[0];
      if(order)rows.sort((a,b)=>String(a[order]??'').localeCompare(String(b[order]??'')));
      const offset=Number(url.searchParams.get('offset')||0);
      const limit=Number(url.searchParams.get('limit')||1000);
      rows=rows.slice(offset,offset+limit);
      const select=url.searchParams.get('select');
      if(select&&select!=='*') rows=rows.map(r=>Object.fromEntries(select.split(',').map(k=>[k,r[k]])));
      return send(String(req.headers.accept).includes('object+json')?rows[0]??null:rows);
    } catch(error){return send({message:String(error)},500);}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {url:'http://127.0.0.1:'+server.address().port,date,bookings,pending,closed,rules,requests,close:()=>new Promise(resolve=>server.close(resolve))};
}
