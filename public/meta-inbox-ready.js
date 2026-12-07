(() => {
 'use strict';
 const anchor=document.querySelector('.calendar-manage-row'),login=document.getElementById('loginOverlay');
 if(!anchor||!login||!document.getElementById('bookingForm')||document.getElementById('metaInboxOpen'))return;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,action,cls='ghost')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',action);return b;};
 const dialog=el('dialog');dialog.id='metaInboxReadyDialog';dialog.setAttribute('aria-labelledby','metaInboxReadyTitle');dialog.classList.add('owner-popup-fixed');
 const heading=el('h2','แชตจองคิว');heading.id='metaInboxReadyTitle';
 const header=el('div',undefined,'owner-popup-header');
 const close=button('×',()=>dialog.close(),'ghost owner-popup-x');close.setAttribute('aria-label','ปิดหน้าต่าง');header.append(heading,close);
 const body=el('div',undefined,'owner-popup-scroll');
 body.append(el('p','เชื่อม Facebook / Instagram เพื่อคัดกรองข้อความจองคิว และจัดการร่วมกันทุกอุปกรณ์'),el('p','ยังไม่ได้เชื่อมต่อบัญชีร้าน ขณะนี้รอเจ้าของร้านตอบรับคำเชิญผู้ทดสอบจาก Meta จึงยังดึงข้อความจริงไม่ได้','meta-ready-note'));
 const guide=el('details',undefined,'meta-ready-guide');
 guide.append(el('summary','วิธียืนยันสิทธิ์ (สำหรับเจ้าของร้าน)'));
 const steps=el('ol');
 for(const step of [
  'เข้าสู่ระบบ Facebook ด้วยบัญชี Sindy Wcrp ที่ได้รับคำเชิญ',
  'กดปุ่มเปิดคำเชิญ Meta ด้านล่าง หากระบบให้เข้าสู่ระบบหรือสมัคร Meta for Developers ให้ทำตามขั้นตอนของ Meta',
  'มองหาคำเชิญ Adore Hair Studio บทบาทผู้ทดสอบ (Tester) แล้วกด ยอมรับ (Accept)',
  'เมื่อยอมรับแล้ว ให้แจ้งปาล์ม (ผู้พัฒนาระบบ) ว่ายืนยันสิทธิ์เรียบร้อยแล้ว'
 ])steps.append(el('li',step));
 guide.append(steps);
 const invite=el('a','เปิดคำเชิญ Meta','meta-ready-invite');invite.href='https://developers.facebook.com/settings/developer/requests/';invite.target='_blank';invite.rel='noopener noreferrer';guide.append(invite);
 guide.append(el('p','หากไม่พบคำเชิญ ให้ตรวจสอบว่าล็อกอินบัญชีถูกต้อง หรือเข้า developers.facebook.com แล้วตรวจคำขอและการแจ้งเตือน หากยังไม่พบให้แจ้งปาล์ม ไม่ต้องส่งรหัสผ่านหรือรหัสยืนยันใด ๆ','meta-ready-note'));
 guide.append(el('p','การตอบรับคำเชิญเป็นเพียงการเตรียมทดสอบ ยังไม่ใช่การอนุญาตให้เว็บไซต์อ่านแชต เมื่อทำเสร็จแล้วผู้พัฒนาจะตรวจสอบและตั้งค่าการเชื่อมต่ออีกครั้ง','meta-ready-note'));
 body.append(guide,button('ปิด',()=>dialog.close()));
 dialog.append(header,body);document.body.append(dialog);
 const menu=button('เชื่อม Facebook / IG',()=>{if(login.classList.contains('hidden')&&!dialog.open)dialog.showModal();},'ghost calendar-manage-btn');menu.id='metaInboxOpen';menu.setAttribute('aria-haspopup','dialog');menu.setAttribute('aria-controls',dialog.id);
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.8','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.8-4.2A8.5 8.5 0 1 1 21 11.5Z M8 10h8 M8 14h5');svg.append(path);menu.prepend(svg);anchor.append(menu);
 document.addEventListener('adore:login-required',()=>{if(dialog.open)dialog.close();});
 new MutationObserver(()=>{if(!login.classList.contains('hidden')&&dialog.open)dialog.close();}).observe(login,{attributes:true,attributeFilter:['class']});
})();