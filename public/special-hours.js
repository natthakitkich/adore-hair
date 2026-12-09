/* Owner-only quick actions: direct special booking + stylist blocking.
   Loaded AFTER online-owner.js. Calendar and normal booking behavior stay unchanged. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const STYLISTS = ['Bank', 'Sindy'];
  const SPECIAL_DURATION = 60;
  const staffPolicy=document.documentElement.dataset.staffPolicy==='true';
  const dur=(staff,gender)=>staffPolicy&&staff==='Bank'&&gender==='female'?120:60;
  const specialDuration=()=>dur($('shSpecialStylist').value,$('shSpecialGender').value);

  const esc = value => String(value ?? '').replace(
    /[&<>"']/g,
    c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c])
  );

  const hh = value => {
    const hour = Math.floor(value / 60);
    const minute = value % 60;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  };

  const toMinute = time => {
    const [hour, minute] = String(time).slice(0, 5).split(':').map(Number);
    return hour * 60 + minute;
  };

  const overlaps = (start, duration, otherStart, otherDuration) => {
    const end = start + duration;
    const otherEnd = otherStart + otherDuration;
    return start < otherEnd && end > otherStart;
  };

  let state = {
    date: '',
    rules: [],
    shop_closed: false
  };

  let rulesErrorDate = '';
  let refreshVersion = 0;
  let bookingVersion = 0;
  let busy = false;
  let returnFocus = null;

  /* =========================
     QUICK ACTION PANEL
  ========================= */
  const panel = document.createElement('section');
  panel.className = 'panel special-hours';
  panel.innerHTML = `
    <details id="shDisclosure" class="sh-disclosure">
      <summary>
        <div class="sh-summary-copy">
          <div class="sh-summary-title">เปิด-ปิดคิวพิเศษช่าง</div>
          <div id="shSummary" class="muted"></div>
        </div>
      </summary>

      <div class="sh-content">
        <div class="sh-heading sh-main-heading">
          <p id="shDate" class="muted"></p>
          <button id="shRefresh" type="button" class="ghost">รีเฟรช</button>
        </div>

        <div class="sh-quick-actions">
          <button id="shOpenSpecial" type="button" class="primary">
            ＋ เพิ่มคิวพิเศษ
          </button>
          <button id="shOpenBlock" type="button" class="ghost">
            ปิดคิวช่าง
          </button>
        </div>

        <p id="shStatus" role="status" class="muted"></p>
        <div id="shRows" class="sh-rows"></div>
      </div>
    </details>
  `;

  bookingForm.closest('.panel').before(panel);
  if(staffPolicy){
    // Remove the unused open/close controls from the everyday view.
    // Keep the existing outside-hours booking function available in Settings.
    panel.hidden=true;panel.style.display='none';
    const settings=document.getElementById('ownerSettingsDialog');
    const actions=document.getElementById('ownerSettingsActions');
    const trigger=document.createElement('button');
    trigger.type='button';trigger.className='ghost';trigger.textContent='เพิ่มคิวนอกเวลาปกติ';
    trigger.id='ownerOutsideHoursBtn';
    trigger.onclick=()=>{settings.close();openSpecialBooking();};
    actions.append(trigger);document.getElementById('ownerSettingsBtn').hidden=false;
  }

  /* =========================
     MODALS
  ========================= */
  document.body.insertAdjacentHTML('beforeend', `
    <div id="shSpecialOverlay" class="overlay hidden special-hours" role="dialog" aria-modal="true" aria-labelledby="shSpecialTitle">
      <div class="modal">
        <div class="modalBody">
          <h2 id="shSpecialTitle">เพิ่มคิวพิเศษ</h2>
          <p class="muted">
            เพิ่มนัดให้ช่างโดยตรง แม้อยู่นอกเวลาปกติ โดยจะไม่เปิดเวลาอื่นเพิ่ม
          </p>

          <form id="shSpecialForm" class="sh-form">
            <label class="field-label" for="shSpecialStylist">ช่าง</label>
            <select id="shSpecialStylist" required>
              <option value="Bank">Bank</option>
              <option value="Sindy">Sindy</option>
            </select>

            <label class="field-label" for="shSpecialDate">วันที่</label>
            <input id="shSpecialDate" type="date" required>

            <label class="field-label" for="shSpecialTime">เวลานัด</label>
            <select id="shSpecialTime" required></select>
            <p id="shSpecialTimeHelp" class="muted sh-inline-help"></p>

            <label class="field-label" for="shSpecialName">ชื่อลูกค้า</label>
            <input id="shSpecialName" maxlength="100" required>

            <label class="field-label" for="shSpecialPhone">เบอร์โทร</label>
            <input id="shSpecialPhone" type="tel" inputmode="tel" maxlength="20">

            <label class="field-label" for="shSpecialGender">เพศ</label>
            <select id="shSpecialGender" required>
              <option value="">เลือกเพศ</option>
              <option value="male">ชาย</option>
              <option value="female">หญิง</option>
            </select>

            <label class="field-label" for="shSpecialService">ทำอะไร</label>
            <select id="shSpecialService" required>
              <option value="">เลือกบริการ</option>
              <option value="ตัดผมชาย">ตัดผมชาย</option>
              <option value="ตัดผมหญิง">ตัดผมหญิง</option>
              <option value="other">อื่น ๆ (พิมพ์เอง)</option>
            </select>

            <input
              id="shSpecialCustomService"
              class="hidden"
              maxlength="200"
              aria-label="รายละเอียดบริการอื่น ๆ"
              placeholder="ระบุบริการ เช่น ทำสี ยืดผม ทำทรีตเมนต์"
            >

            <label class="field-label" for="shSpecialNote">หมายเหตุ</label>
            <textarea id="shSpecialNote" maxlength="2000"></textarea>

            <button id="shSpecialSave" class="primary" type="submit">
              บันทึกคิวพิเศษ
            </button>
          </form>

          <p id="shSpecialError" role="alert"></p>
          <button id="shSpecialClose" class="ghost" type="button">ปิดหน้าต่าง</button>
        </div>
      </div>
    </div>

    <div id="shBlockOverlay" class="overlay hidden special-hours" role="dialog" aria-modal="true" aria-labelledby="shBlockTitle">
      <div class="modal">
        <div class="modalBody">
          <h2 id="shBlockTitle">ปิดคิวช่าง</h2>
          <p class="muted">
            ปิดรับคิวใหม่เฉพาะช่างและช่วงเวลาที่เลือก คิวเดิมจะไม่ถูกลบ
          </p>

          <form id="shBlockForm" class="sh-form">
            <label class="field-label" for="shBlockStylist">ช่าง</label>
            <select id="shBlockStylist" required>
              <option value="Bank">Bank</option>
              <option value="Sindy">Sindy</option>
            </select>

            <label class="field-label" for="shBlockDate">วันที่</label>
            <input id="shBlockDate" type="date" required>

            <label class="field-label" for="shBlockKind">ปิดคิว</label>
            <select id="shBlockKind" required>
              <option value="partial">บางช่วง</option>
              <option value="day">ทั้งวัน</option>
            </select>

            <div id="shBlockRange" class="sh-range">
              <div>
                <label class="field-label" for="shBlockFrom">ตั้งแต่</label>
                <select id="shBlockFrom"></select>
              </div>
              <div>
                <label class="field-label" for="shBlockUntil">ถึงก่อนเวลา</label>
                <select id="shBlockUntil"></select>
              </div>
            </div>

            <label class="field-label" for="shBlockNote">เหตุผล / หมายเหตุ</label>
            <input id="shBlockNote" maxlength="200" placeholder="เช่น ติดธุระ">

            <button id="shBlockSave" class="primary" type="submit">
              บันทึกการปิดคิว
            </button>
          </form>

          <p id="shBlockError" role="alert"></p>
          <button id="shBlockClose" class="ghost" type="button">ปิดหน้าต่าง</button>
        </div>
      </div>
    </div>
  `);

  /* =========================
     TIME OPTIONS
  ========================= */
  for (let value = 0; value <= 1380; value += 30) {
    $('shSpecialTime').add(new Option(hh(value), `${hh(value)}:00`));
  }

  for (let value = 0; value <= 1440; value += 30) {
    if (value < 1440) {
      $('shBlockFrom').add(new Option(hh(value), String(value)));
    }

    if (value > 0) {
      $('shBlockUntil').add(
        new Option(
          value === 1440 ? '24:00 (สิ้นวัน)' : hh(value),
          String(value)
        )
      );
    }
  }

  /* =========================
     API HELPERS
  ========================= */
  async function api(url, options = {}) {
    const response = await ownerFetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(
        data.error || 'ทำรายการไม่สำเร็จ กรุณาลองใหม่'
      );
      error.status = response.status;
      error.code = data.code || '';
      error.data = data;
      throw error;
    }

    return data;
  }

  const post = (url, data) => api(url, {
    method: 'POST',
    body: JSON.stringify(data)
  });

  function setBusy(value) {
    busy = value;

    for (const id of [
      'shSpecialSave',
      'shSpecialClose',
      'shBlockSave',
      'shBlockClose'
    ]) {
      const element = $(id);
      if (element) element.disabled = value;
    }
  }

  function openModal(id, focusId) {
    returnFocus = document.activeElement;
    $(id).classList.remove('hidden');
    requestAnimationFrame(() => $(focusId)?.focus());
  }

  function closeModal(id, force = false) {
    if (busy && !force) return;
    $(id).classList.add('hidden');

    if (returnFocus?.isConnected) {
      returnFocus.focus();
    }
  }

  for (const id of ['shSpecialOverlay', 'shBlockOverlay']) {
    $(id).addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal(id);
        return;
      }

      if (event.key !== 'Tab') return;

      const items = [...$(id).querySelectorAll(
        'button,input,select,textarea,[tabindex="0"]'
      )].filter(element =>
        !element.disabled &&
        !element.hidden &&
        !element.closest('.hidden')
      );

      const first = items[0];
      const last = items.at(-1);

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    });
  }

  /* =========================
     RENDER CURRENT BLOCKS
  ========================= */
  function ruleLabel(rule) {
    if (
      rule.kind === 'closed' &&
      Number(rule.start_min) === 0 &&
      Number(rule.end_min) === 1440
    ) {
      return 'ปิดคิวทั้งวัน';
    }

    if (rule.kind === 'extra') {
      return `ช่วงเปิดพิเศษเดิม ${hh(Number(rule.start_min))}–${hh(Number(rule.end_min))}`;
    }

    return `ปิดคิว ${hh(Number(rule.start_min))}–${hh(Number(rule.end_min))}`;
  }

  function render() {
    const displayDate = formatDisplayDate(state.date || selectedDate);
    $('shDate').textContent = displayDate;
    $('shSummary').textContent = displayDate;

    if (state.shop_closed) {
      $('shStatus').textContent =
        'ร้านปิดทั้งวัน · ต้องเปิดร้านก่อนจึงจะเพิ่มคิวใหม่ได้';
    } else {
      $('shStatus').textContent =
        'เพิ่มคิวพิเศษได้โดยตรง · การปิดคิวมีผลเฉพาะคิวใหม่';
    }

    $('shRows').innerHTML = STYLISTS.map(stylist => {
      const rules = (state.rules || []).filter(
        rule => rule.stylist === stylist
      );

      const content = rules.length
        ? rules.map(rule => `
            <div class="sh-rule ${rule.kind === 'extra' ? 'sh-legacy-rule' : ''}">
              <p>${esc(ruleLabel(rule))}</p>
              ${rule.note ? `<p class="muted">${esc(rule.note)}</p>` : ''}
              ${rule.kind === 'extra' ? '<p class="muted">รายการเดิมจากระบบเปิดช่วงพิเศษ</p>' : ''}
              <div class="sh-actions">
                <button
                  type="button"
                  class="ghost"
                  data-remove-rule="${esc(rule.id)}"
                >
                  ยกเลิกการตั้งค่านี้
                </button>
              </div>
            </div>
          `).join('')
        : '<p class="muted">ไม่มีช่วงปิดคิว</p>';

      return `
        <article class="sh-stylist">
          <div class="sh-heading">
            <span class="badge ${esc(stylist)}">${esc(stylist)}</span>
          </div>
          ${content}
        </article>
      `;
    }).join('');
  }

  async function refresh() {
    if (!loginOverlay.classList.contains('hidden')) return;

    const date = selectedDate;
    const version = ++refreshVersion;

    const displayDate = formatDisplayDate(date);
    $('shDate').textContent = displayDate;
    $('shSummary').textContent = displayDate;

    if(state.date!==date){rulesErrorDate='';state={date:'',rules:[],shop_closed:false};renderTable();renderTimeOptions();}
    try {
      const data = await api(
        `/owner/special-hours?date=${encodeURIComponent(date)}`
      );

      if (version !== refreshVersion || date !== selectedDate) return;

      rulesErrorDate='';
      state = {
        date,
        rules: Array.isArray(data.rules) ? data.rules : [],
        shop_closed: Boolean(data.shop_closed)
      };

      render();
      renderTable();
      renderTimeOptions();
      renderBookingAvailability();
    } catch (error) {
      if (version !== refreshVersion) return;
      $('shStatus').textContent = error.message;
      $('shRows').replaceChildren();
      rulesErrorDate=date;state={date:'',rules:[],shop_closed:false};renderTimeOptions();renderBookingAvailability();
    }
  }

  $('shRefresh').onclick = refresh;

  $('shRows').onclick = event => {
    const button = event.target.closest('[data-remove-rule]');
    if (!button) return;

    const rule = (state.rules || []).find(
      item => String(item.id) === String(button.dataset.removeRule)
    );

    if (!rule) return;

    openConfirm({
      title: 'ยกเลิกการตั้งค่าช่าง',
      message:
        `${rule.stylist} · ${formatDisplayDate(rule.date)} · ${ruleLabel(rule)} ` +
        'คิวลูกค้าที่มีอยู่แล้วจะยังอยู่ครบ',
      onConfirm: async () => {
        try {
          await post('/owner/special-hours/delete', { id: rule.id });
          showToast('ยกเลิกการตั้งค่าแล้ว');
          await refresh();
        } catch (error) {
          showToast(error.message);
        }
      }
    });
  };

  /* =========================
     DIRECT SPECIAL BOOKING
  ========================= */
  const staffOptions=window.adoreStaffOptions;
  function refreshSpecialStaff(){
    if(!staffOptions?.enabled)return;
    const sel=$('shSpecialStylist');
    const existing=sel.querySelector('option[value="Assist"]');
    if(staffOptions.assistActive()&&!existing)sel.add(new Option('Assist','Assist'));
    else if(!staffOptions.assistActive()&&existing){const was=sel.value==='Assist';existing.remove();if(was){sel.value='';configureSpecialService(true);if(!$('shSpecialOverlay').classList.contains('hidden')){loadSpecialTimes();$('shSpecialError').textContent='Assist พักการรับคิวแล้ว กรุณาเลือกช่างอีกครั้ง';}}}
  }
  function configureSpecialService(reset=false){
    if(!staffOptions?.enabled)return;
    const staff=$('shSpecialStylist').value,g=$('shSpecialGender').value,sel=$('shSpecialService'),custom=$('shSpecialCustomService');
    let display=$('shSpecialAutoService');
    if(!display){display=document.createElement('div');display.id='shSpecialAutoService';display.className='staff-service-display';display.setAttribute('role','status');sel.before(display);}
    const auto=staff==='Bank',value=reset?'':sel.value;
    const labels=staff==='Sindy'?staffOptions.sindyServices:staffOptions.oldServices;
    sel.replaceChildren(...staffOptions.staffServiceOptions(staff));
    sel.value=labels.includes(value)||value==='other'?value:'';
    sel.hidden=auto;sel.style.display=auto?'none':'';sel.required=!auto;
    display.hidden=!auto;display.textContent=staffOptions.bankService(g)||'เลือกเพศเพื่อระบุบริการอัตโนมัติ';
    if(reset)custom.value='';
    const other=!auto&&sel.value==='other';custom.classList.toggle('hidden',!other);custom.required=other;
  }
  document.addEventListener('adore:staff-settings',refreshSpecialStaff);
  refreshSpecialStaff();
  function specialServiceValue() {
    if(staffOptions?.enabled&&$('shSpecialStylist').value==='Bank')return staffOptions.bankService($('shSpecialGender').value);
    return $('shSpecialService').value === 'other'
      ? $('shSpecialCustomService').value.trim()
      : $('shSpecialService').value;
  }

  $('shSpecialService').onchange = () => {
    const custom = $('shSpecialService').value === 'other';
    $('shSpecialCustomService').classList.toggle('hidden', !custom);
    $('shSpecialCustomService').required = custom;

    if (custom) {
      $('shSpecialCustomService').focus();
    }
  };

  function rowConflicts(row, date, stylist, start) {
    if (row.date !== date || row.stylist !== stylist) return false;

    return overlaps(
      start,
      specialDuration(),
      toMinute(row.time),
      staffPolicy && row.stylist==='Bank' && row.gender==='female' ? Math.max(120,Number(row.duration_minutes||60)) : Number(row.duration_minutes||60)
    );
  }

  function ruleBlocks(rule, stylist, start, duration=60) {
    if (rule.kind !== 'closed' || rule.stylist !== stylist) return false;

    return staffPolicy ? start<Number(rule.end_min)&&start+duration>Number(rule.start_min) : start>=Number(rule.start_min)&&start<Number(rule.end_min);
  }

  async function loadSpecialTimes() {
    const date = $('shSpecialDate').value;
    const stylist = $('shSpecialStylist').value;
    const version = ++bookingVersion;

    $('shSpecialError').textContent = '';
    $('shSpecialTimeHelp').textContent = 'กำลังตรวจสอบคิว';
    $('shSpecialTime').disabled = true;
    $('shSpecialSave').disabled = true;

    if (!date || !stylist) return;

    try {
      const [availability, hours] = await Promise.all([
        api(`/owner/availability?date=${encodeURIComponent(date)}`),
        api(`/owner/special-hours?date=${encodeURIComponent(date)}`)
      ]);
      const rows = [...availability.bookings, ...availability.pending];

      if (version !== bookingVersion) return;

      const oldValue = $('shSpecialTime').value;
      $('shSpecialTime').replaceChildren();

      const rules = Array.isArray(hours.rules) ? hours.rules : [];
      let availableCount = 0;

      for (let start = 0; start <= 1380; start += 30) {
        const time = `${hh(start)}:00`;
        const conflict = rows.some(
          row => rowConflicts(row, date, stylist, start)
        );
        const blocked = rules.some(
          rule => ruleBlocks(rule, stylist, start, specialDuration())
        );

        const option = new Option(
          `${hh(start)}${conflict ? ' · มีคิวแล้ว' : blocked ? ' · ปิดคิว' : ''}`,
          time
        );

        option.disabled = conflict || blocked || (staffPolicy&&start+specialDuration()>1440);
        option.dataset.blocked = blocked ? '1' : '0';
        $('shSpecialTime').add(option);

        if (!option.disabled) availableCount += 1;
      }

      const enabled = [...$('shSpecialTime').options].filter(
        option => !option.disabled
      );

      const preferred = enabled.find(option => option.value === oldValue)
        || enabled.find(option => option.value === '13:00:00')
        || enabled[0];

      $('shSpecialTime').value = preferred?.value || '';

      if (hours.shop_closed) {
        $('shSpecialTimeHelp').textContent =
          'วันนี้ร้านปิดทั้งวัน ต้องเปิดร้านก่อนจึงจะเพิ่มคิวได้';
        $('shSpecialSave').disabled = true;
      } else if (!availableCount) {
        $('shSpecialTimeHelp').textContent = 'ไม่มีเวลาที่เพิ่มคิวได้';
        $('shSpecialSave').disabled = true;
      } else {
        $('shSpecialTimeHelp').textContent =
          'เวลาที่ปิดคิวหรือมีคิวแล้วจะเลือกไม่ได้';
        $('shSpecialSave').disabled = false;
      }
    } catch (error) {
      if (version !== bookingVersion) return;
      $('shSpecialTimeHelp').textContent = '';
      $('shSpecialError').textContent = error.message;
    } finally {
      if (version === bookingVersion) {
        $('shSpecialTime').disabled = false;
      }
    }
  }

  function openSpecialBooking() {
    $('shSpecialForm').reset();
    $('shSpecialCustomService').classList.add('hidden');
    $('shSpecialCustomService').required = false;
    $('shSpecialError').textContent = '';
    refreshSpecialStaff();
    $('shSpecialStylist').value = (STYLISTS.includes(selectedStylist)||staffOptions?.enabled&&staffOptions.assistActive()&&selectedStylist==='Assist')
      ? selectedStylist
      : 'Bank';
    $('shSpecialDate').value = selectedDate;

    configureSpecialService(true);
    openModal('shSpecialOverlay', 'shSpecialStylist');
    loadSpecialTimes();
  }

  $('shOpenSpecial').onclick = openSpecialBooking;
  $('shSpecialClose').onclick = () => closeModal('shSpecialOverlay');
  $('shSpecialStylist').onchange = ()=>{configureSpecialService(true);loadSpecialTimes();};
  $('shSpecialDate').onchange = loadSpecialTimes;
  if(staffPolicy) $('shSpecialGender').onchange=async()=>{configureSpecialService(false);const previous=$('shSpecialTime').value;await loadSpecialTimes();if(previous&&$('shSpecialTime').value!==previous){$('shSpecialTime').value='';$('shSpecialError').textContent='กรุณาเลือกเวลาที่รองรับระยะเวลาบริการ';}};

  async function saveDirectSpecial(payload) {
    await post('/owner/special-bookings/direct', payload);
    closeModal('shSpecialOverlay', true);
    showBookingSaved(payload, true);

    await Promise.all([
      loadBookings(),
      loadCalendar()
    ]);
  }

  $('shSpecialForm').onsubmit = async event => {
    event.preventDefault();
    if (busy) return;

    const service = specialServiceValue();

    if (!service) {
      $('shSpecialError').textContent = 'กรุณาเลือกหรือระบุบริการ';
      return;
    }

    const payload = {
      date: $('shSpecialDate').value,
      time: $('shSpecialTime').value,
      stylist: $('shSpecialStylist').value,
      name: $('shSpecialName').value.trim(),
      phone: $('shSpecialPhone').value.trim(),
      gender: $('shSpecialGender').value,
      service,
      note: $('shSpecialNote').value.trim(),
      duration_minutes: specialDuration(),
      override_block: false
    };

    if (
      !payload.date ||
      !payload.time ||
      !payload.name ||
      !payload.gender
    ) {
      $('shSpecialError').textContent = 'กรุณากรอกข้อมูลให้ครบถ้วน';
      return;
    }

    setBusy(true);
    $('shSpecialError').textContent = '';

    try {
      await saveDirectSpecial(payload);
    } catch (error) {
      $('shSpecialError').textContent=error.message;
      await loadSpecialTimes();
      $('shSpecialError').textContent=error.message;
    } finally {
      setBusy(false);
    }
  };

  /* =========================
     BLOCK STYLIST
  ========================= */
  $('shBlockKind').onchange = () => {
    const wholeDay = $('shBlockKind').value === 'day';
    $('shBlockRange').classList.toggle('hidden', wholeDay);
    $('shBlockError').textContent = '';
  };

  function openBlockStylist() {
    $('shBlockForm').reset();
    $('shBlockError').textContent = '';
    $('shBlockStylist').value = STYLISTS.includes(selectedStylist)
      ? selectedStylist
      : 'Bank';
    $('shBlockDate').value = selectedDate;
    $('shBlockKind').value = 'partial';
    $('shBlockFrom').value = '1200';
    $('shBlockUntil').value = '1440';
    $('shBlockRange').classList.remove('hidden');

    openModal('shBlockOverlay', 'shBlockStylist');
  }

  $('shOpenBlock').onclick = openBlockStylist;
  $('shBlockClose').onclick = () => closeModal('shBlockOverlay');

  async function commitBlock(payload, confirmToken) {
    await post('/owner/special-hours/add', {
      ...payload,
      confirm_token: confirmToken
    });

    closeModal('shBlockOverlay', true);
    showToast('บันทึกการปิดคิวแล้ว');

    await Promise.all([
      loadBookings(),
      loadCalendar()
    ]);
  }

  $('shBlockForm').onsubmit = async event => {
    event.preventDefault();
    if (busy) return;

    const wholeDay = $('shBlockKind').value === 'day';
    const start = wholeDay ? 0 : Number($('shBlockFrom').value);
    const end = wholeDay ? 1440 : Number($('shBlockUntil').value);

    if (!wholeDay && start >= end) {
      $('shBlockError').textContent = 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม';
      return;
    }

    const payload = {
      date: $('shBlockDate').value,
      stylist: $('shBlockStylist').value,
      kind: 'closed',
      start_min: start,
      end_min: end,
      note: $('shBlockNote').value.trim()
    };

    setBusy(true);
    $('shBlockError').textContent = '';

    try {
      const preview = await post(
        '/owner/special-hours/preview',
        payload
      );

      const affected = Array.isArray(preview.affected)
        ? preview.affected
        : [];

      if (!affected.length) {
        await commitBlock(payload, preview.confirm_token);
        return;
      }

      const sample = affected
        .slice(0, 3)
        .map(item => `${String(item.time).slice(0, 5)} ${item.name || ''}`.trim())
        .join(', ');

      setBusy(false);

      openConfirm({
        title: 'ช่วงนี้มีคิวเดิมอยู่',
        message:
          `พบคิวเดิม ${affected.length} คิว${sample ? ` (${sample}${affected.length > 3 ? ', …' : ''})` : ''} ` +
          'คิวเดิมจะยังอยู่ครบ และระบบจะปิดเฉพาะการรับคิวใหม่ ต้องการดำเนินการต่อหรือไม่?',
        onConfirm: async () => {
          try {
            setBusy(true);
            await commitBlock(payload, preview.confirm_token);
          } catch (error) {
            $('shBlockError').textContent = error.message;
          } finally {
            setBusy(false);
          }
        }
      });
    } catch (error) {
      $('shBlockError').textContent = error.message;
    } finally {
      setBusy(false);
    }
  };

  /* Daily status cards are presentation only: never append them to bookings. */
  const timeHint=document.createElement('p');
  timeHint.className='muted sh-time-hint';timeHint.id='bookingTimeHint';timeHint.setAttribute('role','status');
  timeSelect.setAttribute('aria-describedby',timeHint.id);
  timeSelect.after(timeHint);
  // Visible before opening the time picker, without replacing its real time value.
  const capacity=document.createElement('span');
  capacity.id='bankCapacity';capacity.className='bank-capacity';capacity.hidden=true;
  capacity.setAttribute('role','status');capacity.setAttribute('aria-live','polite');capacity.setAttribute('aria-atomic','true');
  const capacityRows=['male','female'].map(gender=>{
    const row=document.createElement('span');row.className='bank-capacity-row';row.dataset.gender=gender;
    const name=document.createElement('span');name.className='bank-capacity-name';name.textContent=gender==='male'?'👨':'👩';name.setAttribute('aria-hidden','true');
    const value=document.createElement('strong');value.className='bank-capacity-value';value.setAttribute('aria-hidden','true');
    row.append(name,value);capacity.append(row);return {gender,row,value};
  });
  const capacityNote=document.createElement('span');capacityNote.className='bank-capacity-note';capacity.append(capacityNote);
  const timeLabel=timeSelect.parentElement.querySelector('label.field-label');
  if(timeLabel){
    const heading=document.createElement('div');heading.className='bank-time-heading';
    timeLabel.before(heading);heading.append(timeLabel,capacity);timeLabel.htmlFor=timeSelect.id;
  }else{timeSelect.before(capacity);}
  timeSelect.setAttribute('aria-describedby',timeHint.id+' '+capacity.id);
  function renderBankCapacity(slots,ready){
    if(!staffPolicy||selectedStylist!=='Bank'||!ready||!slots.length||slots.some(o=>o.dataset.maleFree===undefined||o.dataset.femaleFree===undefined)){
      capacity.hidden=true;return;
    }
    const descriptions=[];
    for(const {gender,row,value} of capacityRows){
      const duration=dur('Bank',gender);
      // All candidate services in this pass have equal length. Taking the
      // earliest feasible start greedily gives the maximum non-overlapping count.
      const starts=slots.filter(o=>o.dataset[gender+'Free']==='true'&&!startClosed(state,'Bank',o.value,duration)).map(o=>toMinute(o.value)).sort((a,b)=>a-b);
      let count=0,end=-Infinity;
      for(const start of starts){if(start>=end){count++;end=start+duration;}}
      const label=count===0?'เต็มแล้ว':count===1?'คิวสุดท้าย':'เหลือ '+count+' คิว';
      row.dataset.count=String(count);row.dataset.capacityState=count===0?'full':count===1?'last':'available';
      const description=(gender==='male'?'ตัดผมชาย':'ตัดผมหญิง')+' '+label;
      const compact=count===0?'เต็ม':String(count);
      if(value.textContent!==compact)value.textContent=compact;
      row.title=description;descriptions.push(description);
    }
    const description=descriptions.join(' · ')+' (จำนวนคิวแยกตามบริการ ไม่รวมกัน)';
    if(capacityNote.textContent!==description)capacityNote.textContent=description;
    capacity.title=description;
    capacity.hidden=false;
  }
  function startClosed(data,stylist,time,duration=60) {
    const m=toMinute(time);
    return data.shop_closed || data.rules.some(r=>r.kind==='closed' && r.stylist===stylist && (staffPolicy ? m<Number(r.end_min)&&m+duration>Number(r.start_min) : m>=Number(r.start_min)&&m<Number(r.end_min)));
  }
  const originalTimes=renderTimeOptions;
  function syncTimeStatus(){
    const slots=[...timeSelect.options].filter(o=>o.value);
    const available=slots.filter(o=>!o.disabled);
    const shopClosed=isSelectedDateClosed()||(state.date===selectedDate&&state.shop_closed);
    const current=timeSelect.dataset.availabilityDate===selectedDate;
    const loadState=timeSelect.dataset.availabilityState;
    const duration=dur(selectedStylist,document.querySelector('[name=gender]:checked')?.value);
    let status='available',label='',hint='';
    if(shopClosed){status='closed';label='ร้านปิด';hint='ไม่รับคิวใหม่ในวันที่เลือก';}
    else if((current&&loadState==='error')||rulesErrorDate===selectedDate){status='error';label='โหลดเวลาไม่สำเร็จ';hint='กรุณารีเฟรชเพื่อเช็กเวลาว่างอีกครั้ง';}
    else if(!current||loadState!=='ready'||state.date!==selectedDate){status='loading';label='กำลังตรวจสอบคิว…';}
    else if(!available.length){
      if(slots.length&&slots.every(o=>o.dataset.staffClosed==='true')){
        status='staff-closed';label='ช่างปิดรับคิว';hint=selectedStylist+' ปิดรับคิวในช่วงเวลาปกติของวันที่เลือก';
      }else if(slots.length&&slots.every(o=>o.dataset.conflict==='true')){
        status='full';label='คิวเต็มแล้ว';hint=selectedStylist+' ไม่มีเวลาว่างสำหรับบริการ '+duration+' นาที';
      }else{
        status='unavailable';label='ไม่มีคิวว่าง';hint=selectedStylist+' ไม่มีช่วงที่จองได้ตามคิวและเวลาเปิดรับ';
      }
    }
    timeSelect.dataset.slotState=status;timeHint.dataset.slotState=status;timeHint.textContent=hint;
    renderBankCapacity(slots,!shopClosed&&current&&loadState==='ready'&&state.date===selectedDate&&rulesErrorDate!==selectedDate);
    if(status!=='available'){
      const existing=timeSelect.querySelector('option[data-slot-placeholder]');
      const placeholder=existing||new Option(label,'',true,true);
      placeholder.textContent=label;placeholder.disabled=true;placeholder.dataset.slotPlaceholder='true';
      if(!existing)timeSelect.prepend(placeholder);
      timeSelect.value='';timeSelect.disabled=true;bookingSubmitBtn.disabled=true;
    }else{
      timeSelect.querySelector('option[data-slot-placeholder]')?.remove();
      timeSelect.disabled=false;bookingSubmitBtn.disabled=!timeSelect.value;
    }
  }
  renderTimeOptions=function(){
    const wanted=timeSelect.value;originalTimes();
    for(const opt of timeSelect.options){
      if(state.date===selectedDate&&startClosed(state,selectedStylist,opt.value,dur(selectedStylist,document.querySelector('[name=gender]:checked')?.value))){
        opt.disabled=true;opt.dataset.staffClosed='true';opt.textContent=opt.value.slice(0,5)+' · '+selectedStylist+' ปิดคิว';
      }
    }
    const available=[...timeSelect.options].filter(o=>o.value&&!o.disabled);
    timeSelect.value=available.find(o=>o.value===wanted)?.value || available[0]?.value || '';
    syncTimeStatus();
  };
  const originalAvailability=renderBookingAvailability;
  renderBookingAvailability=function(){originalAvailability();syncTimeStatus();};
  // Prevent a submit via Enter while rules are loading or a selected time was closed.
  bookingForm.addEventListener('submit',event=>{
    if(timeSelect.dataset.slotState!=='available' || state.date!==selectedDate || !timeSelect.value || startClosed(state,selectedStylist,timeSelect.value,dur(selectedStylist,document.querySelector('[name=gender]:checked')?.value))){
      event.preventDefault();event.stopImmediatePropagation();showToast('กรุณาเลือกเวลาที่เปิดรับคิว');
    }
  },true);
  const originalTable=renderTable;
  renderTable=function(){
    originalTable();
    const entries=[];
    for(const card of [...listEl.querySelectorAll('.booking-card')]){
      const b=bookings.find(row=>String(row.id)===card.dataset.id);if(!b)continue;
      const m=toMinute(b.time);
      const special=b.is_special===true || m<780 || m>1320 || m%(document.documentElement.dataset.ownerSchemaV3 === 'true' ? 30 : 60)!==0;
      if(special){
        card.classList.add('sh-special-appointment');
        const tag=document.createElement('span');tag.className='sh-daily-tag';tag.textContent='คิวพิเศษ';
        (card.querySelector('.card-main-info')||card).append(tag);
      }
      entries.push({node:card,time:m,order:1,stylist:b.stylist});
    }
    if(state.date===selectedDate){
      const rules=state.shop_closed?[{kind:'closed',stylist:'ทั้งร้าน',start_min:0,end_min:1440,note:'คิวเดิมยังอยู่ครบ'},...state.rules]:state.rules;
      for(const rule of rules){
        if(!['closed','extra'].includes(rule.kind))continue;
        const closed=rule.kind==='closed';const node=document.createElement('article');
        node.className='sh-daily-status '+(closed?'sh-daily-closed':'sh-daily-open');
        const range=Number(rule.start_min)===0&&Number(rule.end_min)===1440?'ทั้งวัน':`${hh(Number(rule.start_min))}–${hh(Number(rule.end_min))}`;
        node.innerHTML=`<div class="sh-daily-head"><strong>${closed?'ปิดคิว':'เปิดช่วงพิเศษ'} · ${esc(rule.stylist)}</strong><span class="sh-daily-range">${esc(range)}</span></div>${rule.note?`<p>${esc(rule.note)}</p>`:''}<small>${closed?'ไม่รับคิวใหม่ในช่วงนี้ · คิวเดิมยังอยู่ครบ':state.shop_closed?'ร้านปิดทั้งวัน · ยังเพิ่มคิวไม่ได้':'ช่วงเปิดเพิ่มเติม · ยังไม่ใช่รายการจองลูกค้า'}</small>`;
        entries.push({node,time:Number(rule.start_min),order:0,stylist:rule.stylist});
      }
    }
    entries.sort((a,b)=>a.time-b.time || a.order-b.order || String(a.stylist).localeCompare(String(b.stylist)));
    for(const e of entries)listEl.append(e.node);
  };
  const originalEditTimes=generateEditTimeOptions;
  let statusEditVersion=0;
  generateEditTimeOptions=async function(date){
    const version=++statusEditVersion,current=editingBooking;if(!current||!date)return;
    await originalEditTimes(date);
    if(version!==statusEditVersion || current!==editingBooking)return;
    editTime.disabled=true;$('saveEdit').disabled=true;
    try{
      const data=await api(`/owner/special-hours?date=${encodeURIComponent(date)}`);
      if(version!==statusEditVersion || current!==editingBooking || editDate.value!==date)return;
      const wanted=editTime.value;
      for(const opt of editTime.options){
        const unchanged=String(current.date).slice(0,10)===date && opt.value.slice(0,5)===current.time.slice(0,5) && (!staffPolicy||current.stylist!=='Bank'||current.gender===document.querySelector('[name=editGender]:checked')?.value);
        if(!unchanged && startClosed(data,current.stylist,opt.value,dur(current.stylist,document.querySelector('[name=editGender]:checked')?.value))){opt.disabled=true;opt.textContent=opt.value.slice(0,5)+' · ปิดคิว';}
      }
      const available=[...editTime.options].filter(o=>!o.disabled);
      editTime.value=available.find(o=>o.value===wanted)?.value||available[0]?.value||'';
      editTime.disabled=false;$('saveEdit').disabled=!editTime.value;
    }catch(error){if(version===statusEditVersion)showToast(error.message);}
  };

  /* =========================
     KEEP PANEL IN SYNC
  ========================= */
  const previousLoadBookings = loadBookings;
  loadBookings = async function () {
    await previousLoadBookings();
    await refresh();
  };

  const previousSaveClosureState = saveClosureState;
  saveClosureState = async function (...args) {
    await previousSaveClosureState(...args);
    await refresh();
  };

  refresh();
})();
