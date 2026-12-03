/*
 * Adore Hair — optional chat name and deposit status on owner booking forms.
 * Additive only: no changes to existing booking endpoints or database schema.
 * The extra information is stored within the already-supported booking note.
 */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const bookingForm = $('bookingForm');
  if (!bookingForm) return;

  const META_START = '[ADORE_BOOKING_EXTRA_V1]';
  const META_END = '[/ADORE_BOOKING_EXTRA_V1]';
  const wiredForms = new WeakSet();
  const structuredDeposits = document.documentElement.dataset.sindyDeposits === 'true';

  function readNote(value) {
    const original = String(value ?? '');
    const start = original.lastIndexOf(META_START);
    const end = original.lastIndexOf(META_END);

    if (start < 0 || end <= start ||
        original.slice(end + META_END.length).trim()) {
      return { note: original, chatName: '', deposit: null };
    }

    try {
      const extra = JSON.parse(
        original.slice(start + META_START.length, end)
      );
      if (!extra || typeof extra !== 'object' ||
          !(extra.deposit == null || ['yes', 'no'].includes(extra.deposit))) {
        throw new Error('Invalid booking extras');
      }
      return {
        note: original.slice(0, start).trimEnd(),
        chatName: String(extra.chat_name ?? ''),
        deposit: extra.deposit ?? null
      };
    } catch {
      // Never discard a customer's original note if the metadata is malformed.
      return { note: original, chatName: '', deposit: null };
    }
  }

  function writeNote(note, chatName, deposit) {
    const clean = readNote(note).note.trim();
    const extra = JSON.stringify({
      chat_name: String(chatName ?? '').trim(),
      ...(deposit === 'yes' || deposit === 'no' ? {deposit} : {})
    });
    return `${clean}${clean ? '\n\n' : ''}${META_START}${extra}${META_END}`;
  }

  function makeChatInput(id) {
    const input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.maxLength = 100;
    input.autocomplete = 'off';
    input.placeholder = 'ชื่อที่ลูกค้าใช้ติดต่อผ่านแชต (ไม่บังคับ)';
    return input;
  }

  function makeLabel(forId, text) {
    const label = document.createElement('label');
    label.className = 'field-label';
    label.htmlFor = forId;
    label.textContent = text;
    return label;
  }

  function makeGroupTitle(text) {
    const title = document.createElement('div');
    title.className = 'field-label';
    title.textContent = text;
    return title;
  }

  function makeDepositChoices(prefix) {
    const group = document.createElement('div');
    group.className = 'gender-group';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'มัดจำ');

    for (const [value, text] of [
      ['yes', 'ใช่'],
      ['no', 'ไม่']
    ]) {
      const option = document.createElement('div');
      option.className = 'gender-option';

      const input = document.createElement('input');
      input.type = 'radio';
      input.id = `${prefix}-${value}`;
      input.name = prefix;
      input.value = value;
      if (value === 'no') {
        input.defaultChecked = true;
        input.checked = true;
      }

      const label = document.createElement('label');
      label.htmlFor = input.id;
      label.textContent = text;

      option.append(input, label);
      group.append(option);
    }
    return group;
  }

  function chosenDeposit(prefix) {
    return document.querySelector(`input[name="${prefix}"]:checked`)?.value
      || 'no';
  }

  function setDeposit(prefix, value) {
    const radio = $(`${prefix}-${value === 'yes' ? 'yes' : 'no'}`);
    if (radio) radio.checked = true;
  }

  // Existing submit handlers read the note synchronously. Temporarily adding
  // metadata at capture phase preserves all their original logic and payloads.
  function wrapNoteForEvent(noteInput, chatInput, depositPrefix) {
    if (!noteInput || !chatInput) return;
    const original = noteInput.value;
    const encoded = writeNote(
      original,
      chatInput.value,
      structuredDeposits ? (depositPrefix === 'ownerEditDeposit' ? readNote(editingBooking?.note).deposit : null) : chosenDeposit(depositPrefix)
    );
    noteInput.value = encoded;

    // Use a task, not a microtask, so the original submit/click handlers see it.
    setTimeout(() => {
      if (noteInput.value === encoded) noteInput.value = original;
    }, 0);
  }

  // Standard owner booking form.
  const serviceGroup = $('service')?.closest('.full');
  if (serviceGroup && !$('ownerChatName')) {
    const chatGroup = document.createElement('div');
    chatGroup.className = 'full';
    chatGroup.append(
      makeLabel('ownerChatName', 'ชื่อแชต (ไม่บังคับ)'),
      makeChatInput('ownerChatName')
    );

    const depositGroup = document.createElement('div');
    depositGroup.className = 'full';
    depositGroup.append(
      makeGroupTitle('มัดจำ'),
      makeDepositChoices('ownerDeposit')
    );
    serviceGroup.after(chatGroup);
    if (!structuredDeposits) chatGroup.after(depositGroup);
  }

  bookingForm.addEventListener('submit', () => {
    wrapNoteForEvent($('note'), $('ownerChatName'), 'ownerDeposit');
  }, true);

  // Existing booking editor (same fields; editing does not erase the extras).
  const editNote = $('editNote');
  const editNoteLabel = editNote?.previousElementSibling;
  if (editNoteLabel && !$('ownerEditChatName')) {
    const chatLabel = makeLabel('ownerEditChatName', 'ชื่อแชต (ไม่บังคับ)');
    const chatInput = makeChatInput('ownerEditChatName');
    const depositLabel = makeGroupTitle('มัดจำ');
    const depositChoices = makeDepositChoices('ownerEditDeposit');
    editNoteLabel.before(chatLabel, chatInput);
    if (!structuredDeposits) editNoteLabel.before(depositLabel, depositChoices);
  }

  function populateEditor() {
    if ($('editOverlay')?.classList.contains('hidden') ||
        typeof editingBooking === 'undefined' || !editingBooking) return;

    const data = readNote(editingBooking.note);
    $('ownerEditChatName').value = data.chatName;
    setDeposit('ownerEditDeposit', data.deposit);
    editNote.value = data.note;
  }

  $('saveEdit')?.addEventListener('click', () => {
    if (typeof editingBooking === 'undefined' || !editingBooking) return;
    wrapNoteForEvent(editNote, $('ownerEditChatName'), 'ownerEditDeposit');
  }, true);

  // The current owner scripts open the edit modal through the Manage button.
  // Watching the modal also supports any additional entry points in the future.
  const editOverlay = $('editOverlay');
  if (editOverlay) {
    const editWatcher = new MutationObserver(populateEditor);
    editWatcher.observe(editOverlay, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  // Special booking is created by the existing special-hours.js when loaded.
  function setupSpecialForm() {
    const form = $('shSpecialForm');
    if (!form || wiredForms.has(form)) return;

    const noteLabel = form.querySelector('label[for="shSpecialNote"]');
    const specialNote = $('shSpecialNote');
    if (!noteLabel || !specialNote) return;

    noteLabel.before(
      makeLabel('ownerSpecialChatName', 'ชื่อแชต (ไม่บังคับ)'),
      makeChatInput('ownerSpecialChatName'),
      ...(!structuredDeposits ? [makeGroupTitle('มัดจำ'),makeDepositChoices('ownerSpecialDeposit')] : [])
    );

    form.addEventListener('submit', () => {
      wrapNoteForEvent(
        specialNote,
        $('ownerSpecialChatName'),
        'ownerSpecialDeposit'
      );
    }, true);
    wiredForms.add(form);
  }

  // After every normal/special render, show the fields separately
  // instead of exposing the internal marker inside the visible notes.
  const listEl = $('list');
  function decorateCards() {
    if (!listEl || typeof bookings === 'undefined' ||
        !Array.isArray(bookings)) return;

    const cards = [...listEl.querySelectorAll('.booking-card')];
    cards.forEach((card, index) => {
      const booking = card.dataset.id
        ? bookings.find(row => String(row.id) === card.dataset.id)
        : bookings[index];
      if (!booking) return;

      const parsed = readNote(booking.note);
      const detail = card.querySelector('.card-detail');
      if (!detail) return;

      // The old renderer displays note as a .card-sub within .card-detail.
      const noteElement = [...detail.querySelectorAll('.card-sub')]
        .find(element => element.textContent.trim().startsWith('หมายเหตุ:'));
      if (noteElement) {
        if (parsed.note) {
          const visible = `หมายเหตุ: ${parsed.note}`;
          if (noteElement.textContent.trim() !== visible) {
            noteElement.textContent = visible;
          }
        } else {
          noteElement.remove();
        }
      }

      let extra = detail.querySelector('.owner-booking-extras');
      const parts = [];
      if (parsed.chatName) parts.push(`ชื่อแชต: ${parsed.chatName}`);
      if (parsed.deposit && !structuredDeposits) {
        parts.push(`มัดจำ: ${parsed.deposit === 'yes' ? 'ใช่' : 'ไม่'}`);
      }
      if (structuredDeposits && booking.stylist === 'Sindy' && !booking.deposit && parsed.deposit === 'yes') parts.push('มัดจำเดิม: ใช่ (ไม่มียอดบันทึก)');
      const display = parts.join(' · ');

      if (!display) {
        extra?.remove();
      } else if (!extra) {
        extra = document.createElement('div');
        extra.className = 'card-sub owner-booking-extras';
        extra.textContent = display;
        const actions = detail.querySelector('.card-actions');
        if (actions) actions.before(extra);
        else detail.append(extra);
      } else if (extra.textContent !== display) {
        extra.textContent = display;
      }
    });
  }

  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      setupSpecialForm();
      decorateCards();
    });
  }

  // The owner scripts render/replace booking cards asynchronously. Observe
  // insertions rather than overriding their functions or changing API calls.
  const observer = new MutationObserver(scheduleRender);
  observer.observe(document.body, { childList: true, subtree: true });
  setupSpecialForm();
  scheduleRender();
})();
