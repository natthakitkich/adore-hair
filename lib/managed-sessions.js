import {createHmac, randomBytes} from 'node:crypto';

export function deviceLabel(ua='') {
  const s=String(ua).slice(0,512);
  const os=/iPhone|iPad|iPod/i.test(s)?'iOS/iPadOS':/Android/i.test(s)?'Android':/Macintosh|Mac OS X/i.test(s)?'macOS':/Windows/i.test(s)?'Windows':/Linux/i.test(s)?'Linux':'Other';
  const browser=/Edg/i.test(s)?'Edge':/Firefox|FxiOS/i.test(s)?'Firefox':/Chrome|CriOS/i.test(s)?'Chrome':/Safari/i.test(s)?'Safari':'Browser';
  return os+' / '+browser;
}

export function createManagedSessions({secret,rpc}) {
  if(typeof secret!=='string'||secret.length<32||typeof rpc!=='function')throw Error('Invalid session store configuration');
  function keyFromCookie(raw=''){
    const values=String(raw||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('adore_session='));
    if(values.length!==1)return null;
    const token=values[0].slice('adore_session='.length);
    if(!/^v2\.[0-9a-f]{64}$/.test(token))return null;
    return digest(token);
  }
  const digest=token=>createHmac('sha256',secret).update('adore-owner-session:v2:').update(token).digest('hex');
  async function call(action,key,extra={}){
    const r=await rpc({p_action:action,p_key:key,...extra});
    if(!r||typeof r.status!=='number')throw Error('Invalid session store response');
    return r;
  }
  const ensure=(r)=>{if(r.status!==200)throw Error('Session store rejected request');return r;};
  return {
    async create(label){
      const token='v2.'+randomBytes(32).toString('hex');
      ensure(await call('create',digest(token),{p_label:label}));
      return token;
    },
    async check(cookie){
      const key=keyFromCookie(cookie);
      if(!key)return null;
      const r=await call('check',key);
      if(r.status===401)return null;
      ensure(r);return {key};
    },
    async logout(cookie){
      const key=keyFromCookie(cookie);
      if(key){const r=await call('logout',key);if(r.status!==401)ensure(r);}
    },
    async list(key){const r=ensure(await call('list',key));if(!Array.isArray(r.devices))throw Error('Invalid devices response');return {devices:r.devices};},
    async revoke(key,id){ensure(await call('revoke',key,{p_id:id}));},
    async revokeAll(key){ensure(await call('revoke_all',key));}
  };
}
