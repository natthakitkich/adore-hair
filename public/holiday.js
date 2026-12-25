(() => {
'use strict';
const start = Date.parse('2026-12-25T00:00:00+07:00');
const end = Date.parse('2027-01-02T00:00:00+07:00');
const now=Date.now;
const wrap = document.querySelector('main.wrap');
if (!wrap || now()<start || now()>=end) return;
const theme=document.createElement('link');
theme.rel='stylesheet';theme.href='/holiday.css';
document.head.append(theme);
const banner=document.createElement('aside');
banner.className='adore-holiday';banner.setAttribute('aria-hidden','true');
banner.innerHTML='<div class="wish">Happy Holidays<span>.</span></div><div class="vignette"><div class="fir"><img alt="" src="/holiday-fir.webp"></div><img class="ride" alt="" src="/holiday-ride.webp"></div>';
for(const [x,y] of [[46,9],[40,32],[61,30],[33,52],[67,49],[23,71],[53,69],[74,66],[37,86],[65,85]]){
const dot=document.createElement('i');dot.style.cssText='left:'+x+'%;top:'+y+'%;animation-delay:'+y/90+'s';banner.querySelector('.fir').append(dot)}
wrap.prepend(banner);
const sky=document.createElement('div');
sky.className='winter-sky';sky.setAttribute('aria-hidden','true');
// Diagnostic-only switch: compare native Safari chrome with/without the fixed snow layer.
const hideSnowLayer = new URLSearchParams(location.search).get('holiday_debug') === 'no-sky';
if (!hideSnowLayer) document.body.append(sky);
const cards=[banner,...wrap.querySelectorAll('.queue-layout .panel:not(.queue-summary-panel),.summary .box')];
cards.forEach((el,i)=>{
 el.classList.add('winter-cap');
 const cap=document.createElement('div');cap.className='winter-bank';cap.setAttribute('aria-hidden','true');
 const key='frost'+i;
 const line=(j)=>Array.from({length:13},(_,n)=>3.9+1.65*Math.sin(n*1.38+j)+1.4*Math.cos(n*2.14+j*.4));
 const path=(j)=>{
 const a=line(j);let d='M0 17 Q2 '+a[0]+' 16 '+a[0];
 for(let k=1;k<13;k++)d+=' c12 0 18 '+(a[k]-a[k-1])+' 30 '+(a[k]-a[k-1]);
 return d+' Q398 '+a[12]+' 400 17 Q396 11 381 12 C307 15 278 10 210 12 S93 11 20 13 Q5 13 0 17Z';
 };
 cap.innerHTML='<svg viewBox="0 0 400 18" preserveAspectRatio="none" width="100%" height="100%"><defs><linearGradient id="'+key+'" x2="0" y2="1"><stop stop-color="var(--ice-top)"/><stop offset="1" stop-color="var(--ice-bottom)"/></linearGradient></defs><path fill="var(--ice-bottom)" opacity=".52" d="'+path(i+3)+'"/><path fill="url(#'+key+')" d="'+path(i)+'"/></svg>';
 el.append(cap);
});
function scatter(){
 const pageHeight=Math.max(document.body.scrollHeight,document.documentElement.scrollHeight,innerHeight);
 const count=Math.min(300,Math.ceil(innerWidth*pageHeight/3000));
 const frag=document.createDocumentFragment();
 for(let i=0;i<count;i++){
 const f=document.createElement('i'),z=Math.random(),t=innerHeight/(25+z*46);
 f.style.cssText='left:'+Math.random()*100+'%;top:'+Math.random()*Math.max(0,pageHeight-innerHeight)+'px;width:'+(1.1+z*2.55)+'px;opacity:'+(0.26+z*.45)+';--wind:'+(Math.random()*38-19)+'px;animation-duration:'+t+'s;animation-delay:-'+Math.random()*t+'s';
 frag.append(f);
 }
 sky.replaceChildren(frag);
}
if (!hideSnowLayer) scatter();let timer;
function resize(){clearTimeout(timer);timer=setTimeout(scatter,160)}
if (!hideSnowLayer) window.addEventListener('resize',resize);
let expiry;
function sync(){
  clearTimeout(expiry);
  const left=end-now();
  if(left>0){expiry=setTimeout(sync,left);return}
  clearTimeout(timer);
  banner.remove();
  sky.remove();
  cards.forEach(el=>{
    el.querySelector('.winter-bank')?.remove();
    el.classList.remove('winter-cap');
  });
  theme.remove();
  window.removeEventListener('resize',resize);
  window.removeEventListener('pageshow',sync);
  document.removeEventListener('visibilitychange',sync);
}
window.addEventListener('pageshow',sync);
document.addEventListener('visibilitychange',sync);
sync();
})();
