(() => {
  'use strict';
  function header(container,heading,closeAction){
    if(!heading||container.querySelector(':scope > .owner-popup-header'))return null;
    const bar=document.createElement('div');bar.className='owner-popup-header';
    const x=document.createElement('button');x.type='button';x.className='ghost owner-popup-x';x.textContent='×';x.setAttribute('aria-label','ปิดหน้าต่าง');
    x.addEventListener('click',closeAction);
    bar.append(heading,x);container.prepend(bar);return bar;
  }
  function install(){
    for(const id of ['ownerSettingsDialog','ownerDevicesDialog','ownerAuditDialog']){
      const dialog=document.getElementById(id);if(!dialog)continue;
      const heading=dialog.querySelector(':scope > h2');if(!heading)continue;
      const bar=header(dialog,heading,()=>dialog.close());if(!bar)continue;
      dialog.classList.add('owner-popup-fixed');
      if(id!=='ownerDevicesDialog'){
        const body=document.createElement('div');body.className='owner-popup-scroll';
        for(const child of Array.from(dialog.children))if(child!==bar)body.append(child);
        dialog.append(body);
      }
    }
    for(const [id,closeId] of [['editOverlay','closeEdit'],['closureOverlay','closeClosure'],['shSpecialOverlay','shSpecialClose'],['shBlockOverlay','shBlockClose']]){
      const overlay=document.getElementById(id),bottom=document.getElementById(closeId);
      if(!overlay||!bottom)continue;
      const modal=overlay.querySelector('.modal'),body=modal?.querySelector('.modalBody'),heading=body?.querySelector(':scope > h2');
      if(!modal||!body||!heading)continue;
      const bar=header(modal,heading,()=>{if(!bottom.disabled)bottom.click();});if(!bar)continue;
      modal.classList.add('owner-popup-overlay-fixed');
      const x=bar.querySelector('button');const sync=()=>{x.disabled=bottom.disabled;};sync();
      new MutationObserver(sync).observe(bottom,{attributes:true,attributeFilter:['disabled']});
    }
  }
  // Owner menu scripts create their dialogs before DOMContentLoaded.
  // Do not add a dismissal route to login, registration or confirmation dialogs.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
