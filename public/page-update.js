(() => {
  const current = Number(document.currentScript.dataset.release);
  const login = document.getElementById('loginOverlay');
  let pending = false, prompt, deadline, expires, last = 0;
  function busy() {
    return document.hidden || !login?.classList.contains('hidden') ||
      document.querySelector('dialog[open], .overlay:not(.hidden), input:focus, textarea:focus, select:focus') ||
      ['name','phone','note'].some(id => document.getElementById(id)?.value.trim());
  }
  function clear() {
    prompt?.remove();
    prompt = null;
    clearTimeout(deadline);
  }
  async function check() {
    if (pending || prompt || busy() || Date.now()-last < 12000) return;
    pending = true;
    last = Date.now();
    try {
      const response = await fetch('/index.html', {cache:'no-store'});
      if (!response.ok) return;
      const html = await response.text();
      const match = html.match(/data-release="(\d+)" data-prompt-until="([^"]+)"/);
      if (!match || +match[1] <= current || busy()) return;
      expires = Date.parse(match[2]);
      const remaining = expires-Date.now();
      if (!(remaining > 0)) return;
      prompt = document.createElement('dialog');
      prompt.style.cssText='border:0;border-radius:24px;padding:22px;box-shadow:0 8px 48px #0003;color-scheme:light dark';
      prompt.setAttribute('aria-label','อัปเดตหน้าเว็บ');
      const button = document.createElement('button');
      button.className='primary';
      button.textContent='รีเฟรชเพื่ออัปเดต';
      button.style.cssText='width:auto;padding:12px 24px;cursor:pointer';
      button.onclick=()=>{button.disabled=true;location.reload()};
      prompt.oncancel=e=>e.preventDefault();
      prompt.append(button);
      document.body.append(prompt);
      prompt.showModal();
      deadline=setTimeout(clear,Math.min(remaining,2147483647));
    } catch { clear(); } finally { pending = false; }
  }
  function resume(){
    if (prompt && Date.now() >= expires) clear();
    check();
  }
  window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',resume);
  setInterval(check,60000);
})();
