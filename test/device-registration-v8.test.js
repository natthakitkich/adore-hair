import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/online-owner.js',import.meta.url),'utf8');
const code=source.slice(source.indexOf('  const deviceHistoryV8='),source.indexOf('  async function start()'));
assert.ok(code.includes('function checkDeviceRegistration'));
function fixture({registered=false,failSave=false,failCheck=false}={}){
  const events={},requests=[],toasts=[],nodes=[];
  let named=registered,lookupFailed=failCheck,clock=10000;
  class Node{
    constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.value='';this.open=false;}
    append(...children){this.children.push(...children);}
    setAttribute(){}
    addEventListener(name,fn){this.listeners[name]=fn;}
    showModal(){this.open=true;}
    close(){this.open=false;this.listeners.close?.();}
    remove(){this.removed=true;}
    focus(){}
  }
  const doc={documentElement:{dataset:{deviceHistoryV8:'true'}},body:new Node('body'),createElement(tag){const n=new Node(tag);nodes.push(n);return n;},addEventListener(name,fn){events[name]=fn;}};
  const ctx={Date:{now:()=>clock},document:doc,window:{addEventListener(){}},loggedIn:true,showToast:s=>toasts.push(s),call:async(url,options={})=>{
    requests.push({url,options});
    if(options.method==='POST'){
      if(failSave)throw Error('save failure');
      const data=JSON.parse(options.body);named=true;return {success:true,registration_required:false,device_name:data.device_name};
    }
    if(lookupFailed)throw Error('check failure');
    return {registration_required:!named,platform:'iPhone / Safari'};
  }};
  vm.createContext(ctx);vm.runInContext(code+'\nthis.check=checkDeviceRegistration;',ctx);
  return {ctx,events,requests,toasts,nodes,advance:ms=>{clock+=ms;},recover:()=>{lookupFailed=false;},dialog:()=>nodes.find(n=>n.tag==='dialog'),form:()=>nodes.find(n=>n.tag==='form'),fields:()=>nodes.filter(n=>n.tag==='input'),button:()=>nodes.find(n=>n.tag==='button')};
}
test('existing unnamed browser opens automatically, saves once, and closes without another prompt',async()=>{
  const f=fixture();await f.ctx.check();
  assert.equal(f.dialog().open,true);
  assert.equal(f.fields()[0].required,true);
  f.fields()[0].value='   ';await f.form().onsubmit({preventDefault(){}});
  assert.equal(f.requests.length,1);
  f.fields()[0].value=' iPhone Bank ';await f.form().onsubmit({preventDefault(){}});
  assert.equal(f.dialog().open,false);
  assert.equal(JSON.parse(f.requests[1].options.body).device_name,'iPhone Bank');
  assert.equal(f.ctx.loggedIn,true);
  await f.ctx.check();assert.equal(f.nodes.filter(n=>n.tag==='dialog').length,1);
});
test('already named browser does not show dialog',async()=>{
 const f=fixture({registered:true});await f.ctx.check();assert.equal(f.dialog(),undefined);
});
test('failed save leaves dialog open and can be retried without logout',async()=>{
 const f=fixture({failSave:true});await f.ctx.check();f.fields()[0].value='Mac';await f.form().onsubmit({preventDefault(){}});
 assert.equal(f.dialog().open,true);assert.equal(f.button().disabled,false);assert.equal(f.ctx.loggedIn,true);
});
test('registration lookup outage does not sign out user',async()=>{
 const f=fixture({failCheck:true});await f.ctx.check();assert.equal(f.ctx.loggedIn,true);assert.equal(f.dialog(),undefined);assert.equal(f.toasts.length,1);
});
test('authentication required closes dialog; concurrent checks do not duplicate it',async()=>{
 const f=fixture();await Promise.all([f.ctx.check(),f.ctx.check()]);
 assert.equal(f.requests.length,1);assert.equal(f.nodes.filter(n=>n.tag==='dialog').length,1);
 f.events['adore:login-required']();assert.equal(f.dialog().open,false);
});

test('automatic quiet retry recovers failed lookup and prompts without a refresh',async()=>{
 const f=fixture({failCheck:true});await f.ctx.check(true);assert.equal(f.toasts.length,0);
 f.recover();await f.ctx.check(true);assert.equal(f.dialog().open,true);assert.equal(f.ctx.loggedIn,true);
 f.fields()[0].value='เครื่องทดสอบ';await f.form().onsubmit({preventDefault(){}});
 const count=f.requests.length;await f.ctx.check(true);await f.ctx.check(true);
 assert.equal(f.requests.length,count);assert.equal(f.dialog().open,false);
});
test('foreground polling and focus listeners call the registration check',()=>{
 assert.match(source,/setInterval\(\(\)=>\{if\(!document.hidden\)void checkDeviceRegistration\(true\);\},15000\)/);
 assert.match(source,/window.addEventListener\('focus',\(\)=>\{if\(!document.hidden\)void checkDeviceRegistration\(true\);\}\)/);
});

test('click anywhere triggers registration and saves without navigation or logout',async()=>{
 const f=fixture();await f.events.click();assert.equal(f.dialog().open,true);
 assert.equal(f.requests.length,1);await f.events.click();assert.equal(f.requests.length,1);
 f.fields()[0].value='เครื่องหน้าร้าน';await f.form().onsubmit({preventDefault(){}});
 assert.equal(f.dialog().open,false);assert.equal(f.ctx.loggedIn,true);
 const count=f.requests.length;f.advance(2000);await f.events.click();assert.equal(f.requests.length,count);
});
test('click retries after a failed lookup but throttles repeated taps',async()=>{
 const f=fixture({failCheck:true});await f.events.click();assert.equal(f.requests.length,1);
 await f.events.click();assert.equal(f.requests.length,1);f.recover();f.advance(1500);
 await f.events.click();assert.equal(f.requests.length,2);assert.equal(f.dialog().open,true);
});
test('hidden or logged out page never requests registration on click',async()=>{
 const f=fixture();f.ctx.document.hidden=true;await f.events.click();assert.equal(f.requests.length,0);
 f.ctx.document.hidden=false;f.ctx.loggedIn=false;await f.events.click();assert.equal(f.requests.length,0);
});
test('already registered device ignores interactions after initial verification',async()=>{
 const f=fixture({registered:true});await f.ctx.check();await f.events.click();assert.equal(f.requests.length,1);assert.equal(f.dialog(),undefined);
});
