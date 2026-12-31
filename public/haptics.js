// Touch feedback only; existing actions remain the sole source of state changes.
(() => {
  'use strict';
  const ios = /iP(?:hone|ad|od)/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const targets = 'button,#calendarDays .day,.tab[data-tab],summary,a[href^="#"],label';
  const radioLabel = el => el.matches('label') && el.control?.matches('input[type="radio"]');
  const eligible = el => el.matches(targets) &&
    (!el.matches('label') || radioLabel(el)) &&
    // Leave large scrollable booking surfaces to Safari's native tap/pan handling.
    !el.closest('[data-no-haptics],.booking-card .toggle-detail,.tl-booking') &&
    !el.closest('.booking-card:not(.expanded) .card-detail') &&
    !el.matches('a[download],a[target],#callPhoneBtn') &&
    (!el.closest('label') || radioLabel(el));
  const disabled = el => el.matches(':disabled,[aria-disabled="true"]') ||
    Boolean(radioLabel(el) && el.control.matches(":disabled"));
  const hitFor = el => el.querySelector(':scope > .adore-haptic-hit');

  function install(el) {
    if (!eligible(el) || hitFor(el)) return;
    // No overlays over controls nested in a menu item, except its own radio.
    if ([...el.querySelectorAll('button,a[href],input,select,textarea,label,[role="button"]')]
        .some(child => !radioLabel(el) || child !== el.control)) return;
    const style = getComputedStyle(el);
    if (style.position === 'static') el.classList.add('adore-haptic-position');
    const hit = document.createElement('input');
    hit.type = 'checkbox';
    hit.setAttribute('switch', '');
    hit.className = 'adore-haptic-hit';
    hit.tabIndex = -1;
    hit.setAttribute('aria-hidden', 'true');
    // Unnamed and explicitly unassociated with any booking form.
    hit.setAttribute('form', 'adore-haptics-no-form');
    hit.autocomplete = 'off';
    hit.style.setProperty('--adore-haptic-radius', style.borderRadius);
    hit.disabled = disabled(el);
    let tapped = false, moved = false, x = 0, y = 0;
    hit.addEventListener('pointerdown', e => {
      tapped = moved = false; x = e.clientX; y = e.clientY;
    });
    hit.addEventListener('pointermove', e => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 14) moved = true;
    });
    hit.addEventListener('pointercancel', () => { moved = true; tapped = false; });
    hit.addEventListener('click', e => {
      e.stopPropagation();
      tapped = e.isTrusted && !moved;
      setTimeout(() => { tapped = false; }, 0);
    });
    hit.addEventListener('input', e => e.stopPropagation());
    hit.addEventListener('change', e => {
      e.stopPropagation();
      if (!tapped || !e.isTrusted || disabled(el) || !el.isConnected || !eligible(el)) return;
      tapped = false;
      // The trusted native switch tap supplies the iOS haptic. Relay ONLY
      // the original action once, preserving default submit/label activation.
      el.click();
    });
    el.append(hit);
  }

  function scan(root) {
    if (!(root instanceof Element) || root.matches('.adore-haptic-hit')) return;
    if (root.matches(targets)) install(root);
    root.querySelectorAll(targets).forEach(install);
    // Existing Assist control remains the same checkbox and handler.
    const assist = root.matches('#ownerAssistState') ? root : root.querySelector('#ownerAssistState');
    if (assist) assist.setAttribute('switch', '');
  }

  function sync(el) {
    const hit = hitFor(el);
    if (hit && hit.disabled !== disabled(el)) hit.disabled = disabled(el);
  }

  if (ios) {
    scan(document.body);
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes') {
          if (record.attributeName === 'aria-expanded') {
            if (record.target.matches('.booking-card .toggle-detail[aria-expanded="true"]')) {
              const detail = record.target.closest('.booking-card').querySelector('.card-detail');
              if (detail) scan(detail);
            }
            continue;
          }
          if (record.target.matches('.adore-haptic-hit')) {
            if (record.target.parentElement) sync(record.target.parentElement);
            continue;
          }
          sync(record.target);
          if (record.target.matches('input[type="radio"]')) {
            [...record.target.labels].forEach(sync);
          }
          continue;
        }
        for (const node of record.addedNodes) scan(node);
        if (record.target instanceof Element && record.target.matches(targets)) install(record.target);
      }
    }).observe(document.body, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'aria-expanded']
    });
  } else {
    // Android and other capable devices: one short pulse per trusted action.
    let lastTap = -Infinity;
    document.addEventListener('click', e => {
      if (!e.isTrusted || e.defaultPrevented || e.button !== 0 ||
          e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
          !(e.target instanceof Element)) return;
      const el = e.target.closest('button,#calendarDays .day,.tab[data-tab],summary,a[href],label,input[type="checkbox"],input[type="radio"],input[type="submit"],select');
      if (!el || (el.matches('label') && !el.control?.matches('input[type="radio"],input[type="checkbox"]')) ||
          disabled(el) || el.closest('[data-no-haptics]') || el.control?.disabled) return;
      const now = performance.now();
      if (now - lastTap < 70) return;
      lastTap = now;
      try { navigator.vibrate?.(12); } catch {}
    }, true);
  }
})();
