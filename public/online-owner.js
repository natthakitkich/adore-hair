(() => {
  'use strict';

  const originalFetch = window.fetch.bind(window);
  const $ = id => document.getElementById(id);
  const CREATE_DURATION = 60;
  const staffPolicy = document.documentElement.dataset.staffPolicy === 'true';
  const bookingDuration = (staff, gender, fallback=60) => staffPolicy && staff==='Bank' ? (gender==='female'?120:60) : staffPolicy && staff==='Sindy' ? 60 : fallback;
  const selectedGender = () => document.querySelector('[name=gender]:checked')?.value;
  const editGender = () => document.querySelector('[name=editGender]:checked')?.value;
  const editEffectiveDuration = (date,time) => editingBooking && editingBooking.date===date && editingBooking.time.slice(0,5)===String(time).slice(0,5) && (editingBooking.stylist!=='Bank'||editingBooking.gender===editGender()) ? editDuration : bookingDuration(editingBooking?.stylist,editGender(),editDuration);

  const staffOptions=document.documentElement.dataset.staffOptions==='true';
  const sindyColorServices=['ทำสีผม','ฟอกสีผม','เติมโคนสีผม','ไฮไลต์ผม','แก้ไขสีผม'];
  const sindyCareServices=['ยืดผม','ทำทรีตเมนต์'];
  const sindyServices=[...sindyColorServices,...sindyCareServices];
  function staffServiceOptions(staff){
    const other=new Option('อื่น ๆ (ระบุ)','other');
    if(staff!=='Sindy')return [new Option('เลือกบริการ',''),...oldServices.map(v=>new Option(v,v)),other];
    const group=(label,values)=>{const g=document.createElement('optgroup');g.label=label;g.append(...values.map(v=>new Option(v,v)));return g;};
    return [new Option('เลือกบริการ',''),group('งานสีผม',sindyColorServices),group('ยืดและบำรุงผม',sindyCareServices),other];
  }
  const oldServices=['ตัดผมชาย','ตัดผมหญิง'];
  const bankService=g=>g==='male'?'ตัดผมชาย':g==='female'?'ตัดผมหญิง':'';
  let assistActive=false;
  let staffSelectionRequired=false;
  window.adoreStaffOptions={enabled:staffOptions,sindyServices,oldServices,staffServiceOptions,bankService,assistActive:()=>assistActive};

  function makeServicePicker(input, id) {
    if(staffOptions) return makeStaffPicker(input,id);

    const select = document.createElement('select');
    select.id = id;
    select.setAttribute('aria-label', 'เลือกบริการ');
    select.required = true;
    select.style.width = '100%';

    for (const [value, label] of [
      ['', 'เลือกบริการ'],
      ['ตัดผมชาย', 'ตัดผมชาย'],
      ['ตัดผมหญิง', 'ตัดผมหญิง'],
      ['other', 'อื่น ๆ(พิมพ์เอง)']
    ]) {
      select.add(new Option(label, value));
    }

    input.before(select);
    input.maxLength = 200;
    input.placeholder = 'ระบุบริการ เช่น ทำสี ยืดผม ทำทรีตเมนต์';
    input.setAttribute('aria-label', 'รายละเอียดบริการอื่น ๆ');

    let draft = '';

    function render() {
      const other = select.value === 'other';
      input.hidden = !other;
      input.style.display = other ? '' : 'none';
      input.required = other;
      input.setCustomValidity('');
    }

    function sync() {
      const value = input.value;

      select.value = !value
        ? ''
        : ['ตัดผมชาย', 'ตัดผมหญิง'].includes(value)
          ? value
          : 'other';

      draft = select.value === 'other' ? value : '';
      render();
    }

    select.addEventListener('change', () => {
      input.value = select.value === 'other'
        ? draft
        : select.value;

      render();

      if (select.value === 'other') {
        input.focus();
      }
    });

    input.addEventListener('input', () => {
      draft = input.value;
      input.setCustomValidity('');
    });

    function validate() {
      if (!select.value) {
        select.reportValidity();
        return false;
      }

      if (select.value === 'other' && !input.value.trim()) {
        input.setCustomValidity('กรุณาระบุว่าทำบริการอะไร');
        input.reportValidity();
        return false;
      }

      return true;
    }

    sync();

    return { sync, validate };
  }

  function makeStaffPicker(input,id){
    const editing=id==='editServiceChoice';
    const select=document.createElement('select');select.id=id;select.style.width='100%';select.setAttribute('aria-label','เลือกบริการ');
    const display=document.createElement('div');display.className='staff-service-display';display.setAttribute('role','status');display.id=id+'Auto';
    input.before(display,select);input.maxLength=200;input.placeholder='ระบุบริการอื่น ๆ';
    let draft='',staff='',legacy=null;
    const gender=()=>editing?editGender():selectedGender();
    function render(){
      const auto=staff==='Bank';
      select.hidden=auto;select.style.display=auto?'none':'';select.required=!auto;
      display.hidden=!auto;
      if(auto){
        const label=legacy&&legacy.gender===gender()&&legacy.service?legacy.service:bankService(gender());
        input.value=label;display.textContent=label || 'เลือกเพศเพื่อระบุบริการอัตโนมัติ';
      }
      const custom=!auto&&select.value==='other';
      input.hidden=!custom;input.style.display=custom?'':'none';input.required=custom;input.setCustomValidity('');
    }
    function sync(nextStaff,reset=false){
      staff=nextStaff||(editing?editingBooking?.stylist:selectedStylist)||'Bank';
      legacy=editing?editingBooking:null;
      const value=reset?'':input.value;
      const labels=staff==='Sindy'?sindyServices:oldServices;
      select.replaceChildren(...staffServiceOptions(staff));
      select.value=value?(labels.includes(value)?value:'other'):'';
      draft=select.value==='other'?value:'';
      input.value=value;render();
    }
    select.addEventListener('change',()=>{input.value=select.value==='other'?draft:select.value;render();if(select.value==='other')input.focus();});
    input.addEventListener('input',()=>{draft=input.value;input.setCustomValidity('');});
    function validate(){
      if(staff==='Bank'){render();if(!gender()){showToast('กรุณาระบุเพศลูกค้า');return false;}return true;}
      if(!select.value){select.reportValidity();return false;}
      if(select.value==='other'&&!input.value.trim()){input.setCustomValidity('กรุณาระบุบริการ');input.reportValidity();return false;}
      return true;
    }
    sync();return {sync,validate,render};
  }

  const createServicePicker = makeServicePicker(
    $('service'),
    'serviceChoice'
  );

  const editServicePicker = makeServicePicker(
    editService,
    'editServiceChoice'
  );

  bookingForm.addEventListener('submit', event => {
    if(staffOptions&&staffSelectionRequired){event.preventDefault();event.stopImmediatePropagation();showToast('Assist พักการรับคิวแล้ว กรุณาเลือกช่างอีกครั้งก่อนบันทึก');return;}
    if (!createServicePicker.validate()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  bookingForm.addEventListener('reset', () => {
    setTimeout(() => createServicePicker.sync(), 0);
  });

  if(staffOptions){
    document.querySelectorAll('.tab[data-tab]').forEach(tab=>tab.addEventListener('click',()=>{if(tab.hidden)return;staffSelectionRequired=false;if(tab.dataset.tab!==selectedStylist)createServicePicker.sync(tab.dataset.tab,true);}));
    bookingForm.addEventListener('change',e=>{if(e.target.name==='gender')createServicePicker.render();});
    document.querySelectorAll('[name=editGender]').forEach(r=>r.addEventListener('change',()=>editServicePicker.render()));
  }

  let pending = [];
  let polling = false;
  let loggedIn = false;
  const uiVersion = document.querySelector('meta[name="adore-ui"]')?.content;
  let checkingBuild = false;
  let updateDialog;
  const draftForms = new Set();
  function rememberDraft(event) {
    const form = event.target.closest('form');
    if (form && ['bookingForm','shSpecialForm','shBlockForm'].includes(form.id)) draftForms.add(form);
  }
  document.addEventListener('input', rememberDraft, true);
  document.addEventListener('change', rememberDraft, true);
  document.addEventListener('reset', event => draftForms.delete(event.target), true);

  function canPrompt() {
    return loggedIn && !document.hidden && !updateDialog &&
      !document.querySelector('dialog[open],.overlay:not(.hidden),input:focus,textarea:focus,select:focus') &&
      ![...draftForms].some(form => form.isConnected && form.getClientRects().length) &&
      !['name','phone','ownerChatName','note'].some(id=>document.getElementById(id)?.value.trim());
  }

  async function checkBuild(version) {
    if (!uiVersion || !version || version === uiVersion || checkingBuild || !canPrompt()) return;
    checkingBuild = true;
    try {
      // Confirm against the document route during rolling deploys.
      const latest = await originalFetch('/index.html', {method:'HEAD',cache:'no-store'});
      if (!latest.ok || latest.headers.get('X-Adore-UI') !== version || !canPrompt()) return;
      const dialog = document.createElement('dialog');
      dialog.setAttribute('aria-label','อัปเดตหน้าเว็บ');
      dialog.style.cssText='border:0;border-radius:22px;padding:18px;box-shadow:0 10px 48px #0003;color-scheme:light dark';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary';
      button.style.cssText='width:auto;min-height:44px;padding:12px 24px;cursor:pointer';
      button.textContent = 'รีเฟรชเพื่ออัปเดต';
      dialog.oncancel = event => event.preventDefault();
      button.onclick = () => { button.disabled = true; location.reload(); };
      dialog.append(button);
      document.body.append(dialog);
      dialog.showModal();
      updateDialog = dialog;
    } catch {
      // Retry on the next successful booking poll.
    } finally { checkingBuild = false; }
  }

  let loadVersion = 0;
  let editVersion = 0;
  let editDuration = 60;

  const escapeHTML = value => String(value ?? '').replace(
    /[&<>"']/g,
    character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[character])
  );

  const minutes = time => {
    const [hour, minute] = String(time).split(':').map(Number);
    return hour * 60 + minute;
  };

  function blocked(rows, date, time, duration, stylist, excludeId) {
    const start = minutes(time);
    const end = start + duration;

    return rows.some(row => {
      if (row.date !== date || row.stylist !== stylist) {
        return false;
      }

      if (
        excludeId != null &&
        String(row.id) === String(excludeId)
      ) {
        return false;
      }

      const otherStart = minutes(row.time);
      const otherEnd =
        otherStart + (staffPolicy && row.stylist==='Bank' && row.gender==='female' ? Math.max(120,Number(row.duration_minutes||60)) : Number(row.duration_minutes||60));

      return start < otherEnd && end > otherStart;
    });
  }

  function requireLogin() {
    loggedIn = false;
    updateDialog?.remove();
    updateDialog = null;
    loginOverlay.classList.remove('hidden');
    document.dispatchEvent(new Event('adore:login-required'));
  }

  async function call(url, options = {}) {
    const response = await ownerFetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

    const result = await response.json().catch(() => ({}));

    if (response.status === 401) {
      requireLogin();
    }

    if (!response.ok) {
      throw new Error(result.error || 'ทำรายการไม่สำเร็จ');
    }

    return result;
  }

  // Shared request helper for the owner scripts; never replace browser fetch.
  ownerFetch = async (input, options = {}) => {
    const inputURL =
      typeof input === 'string' || input instanceof URL
        ? String(input)
        : input.url;

    const url = new URL(inputURL, location.href);

    const method = String(
      options.method ||
      (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const nextOptions = { ...options };

    if (
      url.origin === location.origin &&
      /^\/bookings(?:\/[^/]+)?$/.test(url.pathname) &&
      ['POST', 'PUT'].includes(method) &&
      typeof options.body === 'string'
    ) {
      const body = JSON.parse(options.body);

      body.duration_minutes =
        method === 'POST' ? bookingDuration(body.stylist,body.gender,CREATE_DURATION) : editEffectiveDuration(body.date,body.time);

      nextOptions.body = JSON.stringify(body);
    }

    const response = await originalFetch(input, nextOptions);
    if (method === 'GET' && url.origin === location.origin && response.ok) {
      void checkBuild(response.headers?.get?.('X-Adore-UI'));
    }
    if (
      url.origin === location.origin &&
      response.status === 401
    ) {
      requireLogin();
    }

    return response;
  };

  // Clear any obsolete client-side login marker; server cookie is authoritative.
  try { localStorage.removeItem('adore_logged_in'); } catch {}

  const pinMode = document.documentElement.dataset.loginMode === 'pin';
  pinInput.autocomplete = 'current-password';
  const managedSessions = document.documentElement.dataset.managedSessions === 'true';
  const deviceVerify = document.documentElement.dataset.deviceVerify === 'true';
  let devicePassword;
  if (deviceVerify) {
    devicePassword = document.createElement('input');
    devicePassword.type = 'password';
    devicePassword.autocomplete = 'off';
    devicePassword.placeholder = 'รหัสผ่านยืนยันอุปกรณ์';
    devicePassword.setAttribute('aria-label', 'รหัสผ่านยืนยันอุปกรณ์');
    pinInput.after(devicePassword);
    devicePassword.addEventListener('keydown', e => { if (e.key === 'Enter') loginBtn.click(); });
  }

  if (pinMode) {
    pinInput.maxLength = 4;
    pinInput.pattern = '[0-9]{4}';
    pinInput.setAttribute('inputmode', 'numeric');
    pinInput.placeholder = '••••';
  } else {
    pinInput.removeAttribute('maxlength');
    pinInput.removeAttribute('pattern');
    pinInput.setAttribute('inputmode', 'text');
    pinInput.placeholder = 'รหัสผ่านเจ้าของร้าน';
  }

  const loginDescription =
    loginOverlay.querySelector('.modalBody p');

  if (loginDescription) {
    loginDescription.textContent = pinMode
      ? 'กรุณาใส่ PIN 4 หลัก'
      : 'กรอกรหัสผ่านเจ้าของร้าน';
  }

  // Registration is independent of login. The database, not localStorage, decides
  // whether a browser already has a name. Never revoke sessions to migrate them.
  const deviceHistoryV8=document.documentElement.dataset.deviceHistoryV8==='true';
  let registrationDialog=null,registrationCheck=null,registrationConfirmed=false;
  function displayDeviceRegistration(info){
    if(!loggedIn||info.registration_required!==true||registrationDialog?.open)return;
    const dialog=document.createElement('dialog');dialog.id='ownerDeviceRegistrationDialog';
    dialog.setAttribute('aria-labelledby','ownerDeviceRegistrationTitle');
    const heading=document.createElement('h2');heading.id='ownerDeviceRegistrationTitle';heading.textContent='ตั้งชื่ออุปกรณ์นี้';
    const description=document.createElement('p');description.textContent='ตั้งชื่อเพียงครั้งเดียว เพื่อระบุว่าอุปกรณ์ใดเพิ่ม แก้ไข หรือลบคิว โดยไม่ต้องเข้าสู่ระบบใหม่';
    const detected=document.createElement('p');detected.className='detected-device';detected.textContent='อุปกรณ์ที่ตรวจพบ: '+(info.platform||'เบราว์เซอร์นี้');
    const form=document.createElement('form');
    const fields=[['device_name','ชื่ออุปกรณ์ *','เช่น iPhone ของ Bank',true],['owner_name','ผู้รับผิดชอบ (ไม่บังคับ)','เช่น Bank',false],['model','รุ่นอุปกรณ์ (ไม่บังคับ)','เช่น iPhone 15 Pro Max',false]].map(([key,label,placeholder,required])=>{
      const wrapper=document.createElement('label');wrapper.textContent=label;
      const input=document.createElement('input');input.name=key;input.type='text';input.maxLength=100;input.required=required;input.placeholder=placeholder;input.autocomplete='off';
      wrapper.append(input);form.append(wrapper);return input;
    });
    const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const submit=document.createElement('button');submit.type='submit';submit.className='primary';submit.textContent='บันทึกชื่ออุปกรณ์';
    form.append(status,submit);dialog.append(heading,description,detected,form);document.body.append(dialog);registrationDialog=dialog;
    dialog.addEventListener('cancel',event=>event.preventDefault());
    dialog.addEventListener('close',()=>{dialog.remove();if(registrationDialog===dialog)registrationDialog=null;},{once:true});
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled)return;
      const data=Object.fromEntries(fields.map(input=>[input.name,input.value.trim()]));
      if(!data.device_name){status.textContent='กรุณาระบุชื่ออุปกรณ์';fields[0].focus();return;}
      submit.disabled=true;fields.forEach(input=>input.disabled=true);status.textContent='กำลังบันทึก…';
      try{
        const result=await call('/owner/device-registration',{method:'POST',body:JSON.stringify(data)});
        if(result.success!==true||result.registration_required!==false||!result.device_name)throw Error('ยังยืนยันการบันทึกไม่ได้ กรุณาลองใหม่');
        registrationConfirmed=true;
        if(dialog.open)dialog.close();
        showToast('บันทึกชื่ออุปกรณ์เรียบร้อย');
      }catch(error){
        if(dialog.open)status.textContent=error.message||'บันทึกไม่สำเร็จ กรุณาลองใหม่';
      }finally{submit.disabled=false;fields.forEach(input=>input.disabled=false);}
    };
    dialog.showModal();fields[0].focus();
  }
  function checkDeviceRegistration(quiet=false){
    if(!deviceHistoryV8||!loggedIn||registrationConfirmed||registrationDialog?.open)return Promise.resolve();
    if(registrationCheck)return registrationCheck;
    registrationCheck=(async()=>{
      try{
        const info=await call('/owner/device-registration',{cache:'no-store'});
        if(loggedIn&&info.registration_required===true)displayDeviceRegistration(info);
        else if(loggedIn&&info.registration_required===false)registrationConfirmed=true;
      }catch(error){
        // A registration lookup outage is not a reason to log out a valid session.
        if(loggedIn&&!quiet)showToast('ตรวจสอบชื่ออุปกรณ์ไม่ได้ ระบบจะลองใหม่อัตโนมัติ');
      }finally{registrationCheck=null;}
    })();
    return registrationCheck;
  }
  // Capture clicks anywhere in the page (mouse, touch and keyboard activation).
  // Never cancel the user's original action or reload the page. The existing
  // in-flight/confirmed guards avoid duplicate dialogs and requests.
  let lastRegistrationInteraction=-Infinity;
  function onDeviceRegistrationInteraction(){
    if(!deviceHistoryV8||!loggedIn||document.hidden||registrationConfirmed||registrationDialog?.open)return;
    if(registrationCheck)return registrationCheck;
    const now=Date.now();
    if(now-lastRegistrationInteraction<1500)return;
    lastRegistrationInteraction=now;
    return checkDeviceRegistration(true);
  }
  if(deviceHistoryV8)document.addEventListener('click',onDeviceRegistrationInteraction,{capture:true,passive:true});
  document.addEventListener('adore:login-required',()=>{registrationConfirmed=false;lastRegistrationInteraction=-Infinity;if(registrationDialog?.open)registrationDialog.close();});
  window.addEventListener('pageshow',event=>{if(event.persisted)void checkDeviceRegistration();});
  async function start() {
    loggedIn = true;
    loginOverlay.classList.add('hidden');
    await checkDeviceRegistration();
    if(loggedIn)await init();
  }

  loginBtn.onclick = async () => {
    if (loginBtn.disabled) return;
    loginMsg.textContent = '';
    if (pinMode && !/^[0-9]{4}$/.test(pinInput.value)) {
      loginMsg.textContent = 'กรุณาใส่ PIN 4 หลัก';
      return;
    }

    loginBtn.disabled = true;
    try {
      await call('/owner/login', {
        method: 'POST',
        body: JSON.stringify({ password: pinInput.value, ...(deviceVerify ? {device_password: devicePassword.value} : {}) })
      });

      pinInput.value = '';
      if (devicePassword) devicePassword.value = '';
      await start();
    } catch (error) {
      loginMsg.textContent = error.message;
    } finally {
      if (devicePassword) devicePassword.value = '';
      loginBtn.disabled = false;
    }
  };

  pinInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      loginBtn.click();
    }
  });

  logoutBtn.onclick = async () => {
    try {
      await call('/owner/logout', {
        method: 'POST',
        body: '{}'
      });

      location.reload();
    } catch (error) {
      showToast(error.message);
    }
  };

  function applyAssistSetting(active){
    if(!staffOptions)return;
    assistActive=active===true;
    const tab=document.querySelector('.tab[data-tab="Assist"]');
    const card=$('countAssist').closest('.box');
    if(!assistActive&&selectedStylist==='Assist'){
      staffSelectionRequired=Boolean($('name').value.trim()||$('phone').value.trim()||$('service').value.trim()||$('note').value.trim()||$('ownerChatName')?.value.trim());
      selectedStylist='Bank';tab.classList.remove('active');
      if(staffSelectionRequired)showToast('Assist พักการรับคิวแล้ว กรุณาเลือกช่างอีกครั้งก่อนบันทึก');
      document.querySelector('.tab[data-tab="Bank"]').classList.add('active');
      createServicePicker.sync('Bank',true);
    }
    tab.hidden=!assistActive;card.hidden=!assistActive;
    document.querySelector('.summary').classList.toggle('assist-inactive',!assistActive);
    const state=$('ownerAssistState');if(state){state.checked=assistActive;state.setAttribute('aria-checked',String(assistActive));}
    const status=$('ownerAssistStatus');if(status)status.textContent=assistActive?'เปิดรับคิว':'พักการรับคิว';
    document.dispatchEvent(new CustomEvent('adore:staff-settings',{detail:{assist_active:assistActive}}));
  }
  const settingsButton = $('ownerSettingsBtn');
  const settingsDialog = $('ownerSettingsDialog');
  const settingsActions = $('ownerSettingsActions');
  const normalStep = document.documentElement.dataset.ownerSchemaV3 === 'true' ? 30 : 60;
  const normalTime = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00`;
  settingsButton.onclick = () => { if (loggedIn && !settingsDialog.open) settingsDialog.showModal(); };
  $('ownerSettingsClose').onclick = () => settingsDialog.close();
  document.addEventListener('adore:login-required', () => { if (settingsDialog.open) settingsDialog.close(); });

  if(staffOptions){
    const section=document.createElement('div');section.className='staff-settings-row';
    const label=document.createElement('label');label.htmlFor='ownerAssistState';label.className='staff-settings-label';
    const staffName=document.createElement('strong');staffName.textContent='Assist';
    const staffStatus=document.createElement('span');staffStatus.id='ownerAssistStatus';staffStatus.className='staff-settings-status';staffStatus.textContent='กำลังตรวจสอบสถานะ';
    label.append(staffName,staffStatus);
    const toggle=document.createElement('input');toggle.type='checkbox';toggle.id='ownerAssistState';toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','เปิดรับคิว Assist');toggle.setAttribute('aria-describedby','ownerAssistStatus');toggle.disabled=true;
    section.append(label,toggle);settingsActions.append(section);settingsButton.hidden=false;
    toggle.onchange=async()=>{
      const requested=toggle.checked;toggle.disabled=true;
      try{const data=await call('/owner/staff-settings',{method:'POST',body:JSON.stringify({assist_active:requested})});applyAssistSetting(data.assist_active);await loadBookings();showToast(requested?'เปิดรับคิว Assist แล้ว':'พักการรับคิว Assist แล้ว','success');}
      catch(e){toggle.checked=assistActive;toggle.setAttribute('aria-checked',String(assistActive));showToast(e.message);}
      finally{toggle.disabled=false;}
    };
    applyAssistSetting(false);
  }

  if (managedSessions) {
    const button = document.createElement('button');
    button.className = 'ghost';
    button.type = 'button';
    button.textContent = 'อุปกรณ์';
    button.id = 'ownerDevicesBtn';
    settingsActions.append(button);
    settingsButton.hidden = false;
    const dialog = document.createElement('dialog');
    dialog.id = 'ownerDevicesDialog';
    dialog.setAttribute('aria-label','จัดการอุปกรณ์');
    const heading = document.createElement('h2'); heading.textContent = 'อุปกรณ์ที่เข้าสู่ระบบ';
    const list = document.createElement('div'); list.className='owner-device-list';
    const all = document.createElement('button'); all.type = 'button'; all.className = 'ghost'; all.textContent = 'ออกจากระบบทุกอุปกรณ์';
    const close = document.createElement('button'); close.type = 'button'; close.className = 'ghost'; close.textContent = 'ปิด';
    close.autofocus=true;
    close.onclick = () => dialog.close();
    const footer=document.createElement('div');footer.className='owner-device-footer';footer.append(all,close);
    dialog.append(heading,list,footer);
    document.body.append(dialog);
    document.addEventListener('adore:login-required', () => { if (dialog.open) dialog.close(); list.replaceChildren(); });
    const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
    const formatDeviceDate=value=>{if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleString('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'});};
    const shortPlatform=value=>{
      const parts=String(value||'').split('/').map(x=>x.trim()).filter(Boolean);
      const kind=parts.includes('iPhone')?'iPhone':parts.includes('iPad')?'iPad':parts.includes('iOS')||parts.includes('iPadOS')?'iPhone / iPad':parts.includes('macOS')?'Mac':parts[0]||'ไม่ทราบประเภท';
      const browser=parts.at(-1);
      return parts.length>1&&browser!==kind?kind+' · '+browser:kind;
    };
    async function loadDevices() {
      const data = await call('/owner/devices');
      if (!loggedIn) return;
      list.replaceChildren();
      const v8=document.documentElement.dataset.deviceHistoryV8==='true';
      const devices=[...data.devices].sort((a,b)=>Number(Boolean(b.current))-Number(Boolean(a.current)));
      heading.textContent='อุปกรณ์ ('+devices.length+')';
      if(!devices.length)list.append(el('p','owner-device-empty','ไม่พบอุปกรณ์'));
      for (const device of devices) {
        const row=el('details','owner-device-row');
        if(device.current)row.classList.add('owner-device-current');
        const summary=el('summary','owner-device-summary');
        const identity=el('div','owner-device-identity');
        const nameLine=el('div','owner-device-name-line');
        nameLine.append(el('strong','owner-device-name',v8?(device.device_name||'ยังไม่ตั้งชื่อ'):(device.label||'อุปกรณ์')));
        if(device.current)nameLine.append(el('span','owner-device-current-label','เครื่องนี้'));
        const subtitle=[shortPlatform(device.platform||device.label)];
        if(v8&&!device.device_name&&!device.device_id)subtitle.push('รอลงทะเบียน');
        identity.append(nameLine,el('p','owner-device-subtitle',subtitle.join(' · ')));
        summary.append(identity,el('span','owner-device-chevron','›'));
        row.append(summary);
        const content=el('div','owner-device-expanded');
        const facts=el('dl','owner-device-facts');
        const addFact=(label,value)=>{if(value){facts.append(el('dt','',label),el('dd','',value));}};
        if(v8){
          addFact('รุ่นเครื่อง',device.model?device.model+' (ระบุเอง)':null);
          addFact('ผู้รับผิดชอบ',device.owner_name);
          addFact('ระบบ / เบราว์เซอร์',device.platform||device.label);
          addFact('ตรวจพบล่าสุด',device.last_seen?formatDeviceDate(device.last_seen):null);
          addFact('รหัสเครื่อง',device.device_id?device.device_id.slice(-8):null);
        }
        addFact('หมดอายุเซสชัน',formatDeviceDate(device.expires_at));
        content.append(facts);
        const actions=el('div','owner-device-actions');
        const revoke=el('button','ghost','ออกจากระบบ');revoke.type='button';
        revoke.onclick=async()=>{
          if(!window.confirm('ออกจากระบบอุปกรณ์นี้?'))return;
          revoke.disabled=true;
          try{
            await call('/owner/devices/revoke',{method:'POST',body:JSON.stringify({id:device.id})});
            if(device.current)location.reload();else await loadDevices();
          }catch(e){showToast(e.message);revoke.disabled=false;}
        };
        if(v8&&device.device_id){
          const rename=el('button','ghost','แก้ไขชื่อ');rename.type='button';
          rename.onclick=()=>{
            if(content.querySelector('form'))return;
            const form=el('form','owner-device-edit');
            const inputs=[['device_name','ชื่ออุปกรณ์',device.device_name],['owner_name','ผู้รับผิดชอบ (ไม่บังคับ)',device.owner_name],['model','รุ่นเครื่อง (ไม่บังคับ)',device.model]].map(([key,title,value])=>{
              const field=el('label','',title);
              const input=document.createElement('input');input.type='text';input.maxLength=100;input.value=value||'';input.name=key;input.required=key==='device_name';field.append(input);form.append(field);return input;
            });
            const buttons=el('div','owner-device-actions');
            const save=el('button','primary','บันทึก');save.type='submit';
            const cancel=el('button','ghost','ยกเลิก');cancel.type='button';cancel.onclick=()=>form.remove();
            buttons.append(save,cancel);form.append(buttons);content.append(form);inputs[0].focus();
            form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await call('/owner/devices/rename',{method:'POST',body:JSON.stringify({id:device.id,...Object.fromEntries(inputs.map(i=>[i.name,i.value]))})});await loadDevices();}catch(error){showToast(error.message);save.disabled=false;}};
          };
          actions.append(rename);
        }else if(v8){content.append(el('p','owner-device-subtitle','เปิดเว็บจากเครื่องนั้นเพื่อตั้งชื่อ'));}
        actions.append(revoke);content.append(actions);row.append(content);list.append(row);
        row.addEventListener('toggle',()=>{if(row.open)for(const other of list.querySelectorAll('details[open]'))if(other!==row)other.open=false;});
      }
      list.scrollTop=0;
    }
    button.onclick = async () => {
      if (settingsDialog.open) settingsDialog.close();
      try { await loadDevices(); if (loggedIn && !dialog.open){dialog.showModal();list.scrollTop=0;close.focus({preventScroll:true});} }
      catch (e) { showToast(e.message); }
    };
    all.onclick = async () => {
      if (!window.confirm('ออกจากระบบทุกอุปกรณ์ รวมถึงเครื่องนี้?')) return;
      all.disabled = true;
      try { await call('/owner/devices/revoke-all',{method:'POST',body:'{}'}); location.reload(); }
      catch (e) { showToast(e.message); all.disabled = false; }
    };
  }

  renderTimeOptions = function () {
    const previous = timeSelect.value;
    timeSelect.innerHTML = '';

    for (let minute = 780; minute <= 1320; minute += normalStep) {
      const time = normalTime(minute);
      const option = document.createElement('option');

      option.value = time;
      option.textContent = time.slice(0, 5);
      const rows=[...bookings, ...pending];
      const conflict=blocked(rows,selectedDate,time,bookingDuration(selectedStylist,selectedGender()),selectedStylist);
      option.disabled=conflict;
      if(conflict){option.dataset.conflict='true';option.textContent=time.slice(0,5)+' · ไม่ว่าง';}
      // The two service capacities use the exact same booking conflict predicate
      // as the existing selector, independently of the currently selected gender.
      if(staffPolicy&&selectedStylist==='Bank'){
        for(const gender of ['male','female']){
          option.dataset[gender+'Free']=String(!blocked(rows,selectedDate,time,bookingDuration('Bank',gender),'Bank'));
        }
      }

      timeSelect.appendChild(option);
    }

    const available =
      [...timeSelect.options].filter(x => !x.disabled);

    timeSelect.value =
      available.some(x => x.value === previous)
        ? previous
        : available[0]?.value || '';
  };

  if(staffPolicy) bookingForm.addEventListener('change',e=>{
    if(e.target.name!=='gender')return;
    const previous=timeSelect.value;renderTimeOptions();
    if(previous&&timeSelect.value!==previous){
      if([...timeSelect.options].some(o=>o.value&&!o.disabled)&&timeSelect.dataset.slotState==='available'){
        const prompt=new Option('เลือกเวลาใหม่','',true,true);prompt.disabled=true;timeSelect.prepend(prompt);timeSelect.value='';
        timeSelect.disabled=false;bookingSubmitBtn.disabled=true;
        showToast('เวลาที่เลือกไม่พอกับระยะเวลาบริการ กรุณาเลือกเวลาใหม่');
      }
    }
  });
  if(staffPolicy) timeSelect.addEventListener('change',()=>{renderBookingAvailability();});

  loadBookings = async function () {
    const version = ++loadVersion;
    const date = selectedDate;
    if(timeSelect.dataset.availabilityDate!==date||timeSelect.dataset.availabilityState!=='ready'){
      timeSelect.dataset.availabilityDate=date;timeSelect.dataset.availabilityState='loading';renderTimeOptions();
    }
    document.dispatchEvent(new CustomEvent('adore:timeline-loading',{detail:{date}}));

    try {
      const data = await call(
        `/owner/availability?date=${encodeURIComponent(date)}`
      );

      if (
        version !== loadVersion ||
        date !== selectedDate
      ) {
        return;
      }

      if(staffOptions){
        if(typeof data.staff_settings?.assist_active!=='boolean')throw Error('ไม่สามารถโหลดการตั้งค่าช่าง');
        applyAssistSetting(data.staff_settings.assist_active);$('ownerAssistState').disabled=false;
      }
      bookings = data.bookings;
      pending = data.pending;
      timeSelect.dataset.availabilityDate=date;timeSelect.dataset.availabilityState='ready';
      renderSummary();
      renderTimeOptions();
      renderTable();
      renderBookingAvailability();
      document.dispatchEvent(new CustomEvent('adore:timeline-ready',{detail:{date,rows:bookings,assistActive}}));
    } catch (error) {
      if(version===loadVersion&&date===selectedDate){
        timeSelect.dataset.availabilityDate=date;timeSelect.dataset.availabilityState='error';renderTimeOptions();renderBookingAvailability();
        document.dispatchEvent(new CustomEvent('adore:timeline-error',{detail:{date}}));
      }
      showToast(error.message);
    }
  };

  renderTable = function () {
    const expanded = new Set(
      [...listEl.querySelectorAll('.booking-card.expanded')]
        .map(card => card.dataset.id)
    );

    listEl.innerHTML = '';

    for (const booking of bookings) {
      const card = document.createElement('div');

      card.className = 'booking-card';
      card.dataset.id = String(booking.id);

      if (expanded.has(String(booking.id))) {
        card.classList.add('expanded');
      }

      const cleanPhone =
        String(booking.phone || '').replace(/[^\d+]/g, '');

      card.innerHTML = `
        <div class="card-main">
          <div class="time-pill">
            ${escapeHTML(booking.time.slice(0, 5))}
          </div>
          <button class="card-main-info toggle-detail" type="button" aria-expanded="${card.classList.contains('expanded')}" title="ดูหรือย่อรายละเอียดคิว">
            <span class="card-identity">
              <span class="badge ${escapeHTML(booking.stylist)}">
                ${escapeHTML(booking.stylist)}
              </span>
              <span class="card-name">${escapeHTML(booking.name)}</span>
              <span class="card-gender" aria-label="${booking.gender === 'male' ? 'ชาย' : 'หญิง'}">${booking.gender === 'male' ? '👨' : '👩'}</span>
              <span class="card-detail-chevron" aria-hidden="true"></span>
            </span>
            <span class="card-sub">${escapeHTML(booking.service || '')}</span>
          </button>
          <div class="card-quick-actions">
            ${cleanPhone ? `<a class="phone-quick" href="tel:${cleanPhone}" aria-label="โทรหาลูกค้า"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.8 12.8 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.8 12.8 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg></a>` : ''}
          </div>
        </div>
        <div class="card-detail">
          ${
            cleanPhone
              ? `<a class="phone-call" href="tel:${cleanPhone}">
                   โทร: ${escapeHTML(booking.phone)}
                 </a>`
              : '<div class="muted">ไม่มีเบอร์โทร</div>'
          }
          ${
            booking.note
              ? `<div class="card-sub">
                   หมายเหตุ: ${escapeHTML(booking.note)}
                 </div>`
              : ''
          }
          ${staffPolicy && booking.sindy_overlap_confirmed===true ? '<div class="card-sub">คิวซ้อนเดิม (ก่อนเปลี่ยนเงื่อนไข)</div>' : ''}
          <div class="card-actions">
            <button class="ghost manage-btn" type="button">
              จัดการ
            </button>
          </div>
        </div>
      `;

      // Render the deposit label with every card, including special-hours re-renders.
      const depositLabel = window.adoreDepositLabel?.(booking);
      if (depositLabel) {
        const tag = document.createElement('span');
        tag.className = 'deposit-tag';
        tag.dataset.status = booking.deposit?.status || 'unknown';
        tag.textContent = depositLabel;
        card.querySelector('.card-sub').after(tag);
      }

      card.querySelector('.toggle-detail').onclick = event => {
        event.stopPropagation();
        card.classList.toggle('expanded');

        const expanded = card.classList.contains('expanded');
        event.currentTarget.setAttribute('aria-expanded', String(expanded));
      };

      card.querySelector('.manage-btn').onclick = () => {
        openEditModal(booking);
      };

      listEl.appendChild(card);
    }
  };

  const originalOpenEdit = openEditModal;

  openEditModal = function (booking) {
    editDuration = Number(booking.duration_minutes || 60);
    originalOpenEdit(booking);
    editServicePicker.sync();
  };

  generateEditTimeOptions = async function (date) {
    if (!editingBooking || !date) return;

    const version = ++editVersion;
    const current = editingBooking;
    const previous = editTime.value || current.time;

    editTime.disabled = true;
    $('saveEdit').disabled = true;

    try {
      const data = await call(
        `/owner/availability?date=${encodeURIComponent(date)}`
      );
      const rows = [...data.bookings, ...data.pending];

      if (
        version !== editVersion ||
        editingBooking !== current
      ) {
        return;
      }

      editTime.innerHTML = '';

      for (let minute = 780; minute <= 1320; minute += normalStep) {
        const time = normalTime(minute);
        const option = document.createElement('option');

        option.value = time;
        option.textContent = time.slice(0, 5);
        const unchanged=date===current.date&&time.slice(0,5)===current.time.slice(0,5)&&(current.stylist!=='Bank'||current.gender===editGender());
        const conflict=blocked(rows,date,time,editEffectiveDuration(date,time),current.stylist,current.id);
        option.disabled=staffPolicy&&unchanged?false:conflict;

        editTime.appendChild(option);
      }

      if (date === current.date && ![...editTime.options].some(x => x.value === current.time)) {
        editTime.add(new Option(current.time.slice(0, 5) + ' · คิวพิเศษเดิม', current.time));
      }

      const available =
        [...editTime.options].filter(x => !x.disabled);

      editTime.value =
        available.some(x => x.value === previous)
          ? previous
          : available[0]?.value || '';

      $('saveEdit').disabled = !editTime.value;
    } catch (error) {
      showToast(error.message);
    } finally {
      if (version === editVersion) {
        editTime.disabled = false;
      }
    }
  };

  if(staffPolicy) document.querySelectorAll('[name=editGender]').forEach(r=>r.addEventListener('change',async()=>{
    const previous=editTime.value;await generateEditTimeOptions(editDate.value);
    if(previous&&editTime.value!==previous){editTime.value='';$('saveEdit').disabled=true;showToast('กรุณาเลือกเวลาที่รองรับระยะเวลาบริการ');}
  }));
  if(staffPolicy) editTime.addEventListener('change',()=>{$('saveEdit').disabled=!editTime.value;});
  editDate.onchange = () => {
    generateEditTimeOptions(editDate.value);
  };

  $('saveEdit').onclick = async () => {
    if (!editingBooking || !editTime.value) return;
    if (!editServicePicker.validate()) return;

    const button = $('saveEdit');
    button.disabled = true;

    try {
      await call(
        `/bookings/${encodeURIComponent(editingBooking.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            date: editDate.value,
            time: editTime.value,
            name: editName.value.trim(),
            phone: editPhone.value.trim(),
            gender:
              document.querySelector('[name=editGender]:checked')?.value,
            service: editService.value.trim(),
            note: editNote.value.trim(),
            duration_minutes: editEffectiveDuration(editDate.value,editTime.value)
          })
        }
      );

      editOverlay.classList.add('hidden');
      showToast('บันทึกการแก้ไขคิวสำเร็จแล้ว', 'success');

      await Promise.all([
        loadBookings(),
        loadCalendar()
      ]);
    } catch (error) {
      showToast(error.message);
    } finally {
      button.disabled = false;
    }
  };

  $('deleteEdit').onclick = () => {
    if (!editingBooking) return;

    const id = editingBooking.id;

    openConfirm({
      title: 'ลบคิว',
      message:
        document.documentElement.dataset.sindyDeposits==='true' && editingBooking.stylist==='Sindy' && editingBooking.deposit
          ? 'การลบคิวนี้จะลบข้อมูลมัดจำและสลิปที่แนบไว้ด้วย (หากมี) ไม่ใช่การคืนเงิน กรุณาตรวจสอบและเก็บหลักฐานที่จำเป็นก่อนยืนยัน'
          : 'ยืนยันลบคิวนี้ใช่หรือไม่ หากเป็นคิวออนไลน์เดิม รายการจะถูกยกเลิก',
      onConfirm: async () => {
        try {
          await call(`/bookings/${encodeURIComponent(id)}`, {
            method: 'DELETE'
          });

          editOverlay.classList.add('hidden');
          showToast('ลบคิวเรียบร้อยแล้ว');

          await Promise.all([
            loadBookings(),
            loadCalendar()
          ]);
        } catch (error) {
          showToast(error.message);
        }
      }
    });
  };

  async function refresh() {
    if (!loggedIn || polling || document.hidden) return;

    polling = true;

    try {
      // Never replace the booking cards while an edit dialog is open.
      if (!editOverlay.classList.contains('hidden')) return;

      const results = await Promise.allSettled([
        loadBookings(),
        loadCalendar(),
        loadClosedDays()
      ]);

      for (const result of results) {
        if (result.status === 'rejected') {
          console.warn(result.reason);
        }
      }

      renderCalendar();
      renderBookingAvailability();
    } finally {
      polling = false;
    }
  }

  setInterval(refresh, 15000);
  // Independent of booking refresh; retry a pending registration automatically.
  // Never reload the page or interrupt authentication merely to request a name.
  if(deviceHistoryV8)setInterval(()=>{if(!document.hidden)void checkDeviceRegistration(true);},15000);
  window.addEventListener('focus',()=>{if(!document.hidden)void checkDeviceRegistration(true);});

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void refresh();
      void checkDeviceRegistration();
    }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await call('/owner/session');
      await start();
    } catch (error) {
      requireLogin();
      loginMsg.textContent = error.message;
    }
  });
})();

// END ADORE SERVICE PICKER