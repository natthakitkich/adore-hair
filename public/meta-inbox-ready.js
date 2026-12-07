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
 body.append(el('p','เชื่อม Facebook / Instagram เพื่อคัดกรองข้อความจองคิว และจัดการร่วมกันทุกอุปกรณ์'),el('p','ยังไม่ได้เชื่อมต่อบัญชีร้าน ขณะนี้รอการตั้งค่าและการอนุญาตจาก Meta จึงยังดึงข้อความจริงไม่ได้','meta-ready-note'),button('ปิด',()=>dialog.close()));
 dialog.append(header,body);document.body.append(dialog);
 const menu=button('เชื่อม Facebook / IG',()=>{if(login.classList.contains('hidden')&&!dialog.open)dialog.showModal();},'ghost calendar-manage-btn');menu.id='metaInboxOpen';menu.setAttribute('aria-haspopup','dialog');menu.setAttribute('aria-controls',dialog.id);
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.8','aria-hidden':'true'}))svg.setAttribute(k,v);
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.8-4.2A8.5 8.5 0 1 1 21 11.5Z M8 10h8 M8 14h5');svg.append(path);menu.prepend(svg);anchor.append(menu);
 document.addEventListener('adore:login-required',()=>{if(dialog.open)dialog.close();});
 new MutationObserver(()=>{if(!login.classList.contains('hidden')&&dialog.open)dialog.close();}).observe(login,{attributes:true,attributeFilter:['class']});
})();