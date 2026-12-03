// Render the actual owner HTML and load ALL production booking scripts in their real order.
import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('public/index.html','utf8');
const boot=`<script>
window.__v71Errors=[];window.addEventListener('error',e=>window.__v71Errors.push(e.message));
window.__v71Requests=[];
window.fetch=async(input,options={})=>{
 const u=new URL(typeof input==='string'?input:input.url,location.href);
 const method=options.method||'GET';
 if(options.body)window.__v71Requests.push({path:u.pathname,method,body:JSON.parse(options.body)});
 let data={};
 if(u.pathname==='/owner/availability')data={bookings:[],pending:[],staff_settings:{assist_active:false}};
 else if(u.pathname==='/closed-days'||u.pathname==='/owner/requests'||u.pathname==='/owner/special-hours')data=[];
 return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
};
</script>`;
const checks=`<pre id="v71-result">PENDING</pre><script>
(async()=>{
 const $=id=>document.getElementById(id),check=(x,m)=>{if(!x)throw Error(m);};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const dark=matchMedia('(prefers-color-scheme: dark)').matches;
 const primary=dark?'rgb(238, 245, 252)':'rgb(31, 48, 66)';
 const secondary=dark?'rgb(187, 205, 221)':'rgb(75, 96, 115)';
 const color=(el)=>getComputedStyle(el).color;
 function checkDepositColors(panel){
  check(color(panel.querySelector('legend'))===primary,'deposit heading contrast '+color(panel.querySelector('legend')));
  for(const label of panel.querySelectorAll('label'))check(color(label)===primary,'deposit label contrast '+label.textContent+' '+color(label));
  for(const hint of panel.querySelectorAll('small'))check(color(hint)===secondary,'deposit hint contrast '+hint.textContent+' '+color(hint));
  for(const input of panel.querySelectorAll('input'))check(color(input)===primary,'deposit input contrast '+input.id+' '+color(input));
 }

 try{
  await wait(200);
  check(!window.__v71Errors.length,'script errors: '+window.__v71Errors.join('; '));
  const main=$('depositStatus').closest('fieldset'),edit=$('editDepositStatus').closest('fieldset'),special=$('specialDepositStatus').closest('fieldset');
  check(main.hidden&&getComputedStyle(main).display==='none','Bank invisible');
  check(!document.querySelector('input[name=ownerDeposit],input[name=ownerEditDeposit],input[name=ownerSpecialDeposit]'),'legacy duplicate');
  check($('ownerChatName')&&$('ownerEditChatName')&&$('ownerSpecialChatName'),'chat fields retained');
  document.querySelector('.tab[data-tab=Sindy]').click();check(!main.hidden,'Sindy visible');
  check($('depositNo').getAttribute('aria-pressed')==='true','default no');
  check($('depositAmount').parentElement.hidden&&$('depositSlip').parentElement.hidden,'no amount or slip');
  const request=(path='/bookings',method='POST')=>ownerFetch(path,{method,body:JSON.stringify({stylist:selectedStylist,gender:'female',date:selectedDate,time:'13:00'})});
  await request();check(window.__v71Requests.at(-1).body.deposit.status==='none','no can save');
  $('depositYes').click();check(!$('depositAmount').parentElement.hidden&&!$('depositSlip').parentElement.hidden,'yes reveals both');
  checkDepositColors(main);
  $('depositAmount').value='300';await request();check(window.__v71Requests.at(-1).body.deposit.amount_satang===30000&&!window.__v71Requests.at(-1).body.deposit.slip_jpeg,'slip optional');
  document.querySelector('.tab[data-tab=Bank]').click();check(main.hidden,'Bank hidden after switch');await request();check(!('deposit' in window.__v71Requests.at(-1).body),'Bank payload clean');
  const b={id:1,stylist:'Sindy',date:selectedDate,time:'13:00',name:'Synthetic',gender:'female',service:'ทำสีผม',note:'หมายเหตุเดิม\\n\\n[ADORE_BOOKING_EXTRA_V1]{"chat_name":"Chat Example","deposit":"yes"}[/ADORE_BOOKING_EXTRA_V1]',duration_minutes:60};
  openEditModal(b);await wait(50);check(!edit.hidden&&$('ownerEditChatName').value==='Chat Example'&&$('editNote').value==='หมายเหตุเดิม','legacy note and chat');
  $('editDepositYes').click();checkDepositColors(edit);
  $('closeEdit').click();await wait(10);openEditModal({...b,stylist:'Bank'});await wait(50);check(edit.hidden,'Bank edit hidden');$('closeEdit').click();
  $('shOpenSpecial').click();await wait(50);check(special.hidden,'Bank special hidden');$('shSpecialStylist').value='Sindy';$('shSpecialStylist').dispatchEvent(new Event('change',{bubbles:true}));check(!special.hidden&&$('specialDepositNo').getAttribute('aria-pressed')==='true','Sindy special no');$('specialDepositYes').click();check(!$('specialDepositSlip').parentElement.hidden,'special slip optional');checkDepositColors(special);
  check(!window.__v71Errors.length,'runtime error: '+window.__v71Errors.join('; '));
  const themeResult=document.createElement('pre');themeResult.id='v72-theme';themeResult.textContent=dark?'dark':'light';$('v71-result').after(themeResult);$('v71-result').textContent='V71_FULL_PAGE_PASS';
 }catch(e){$('v71-result').textContent='V71_FULL_PAGE_FAIL: '+e.message;}
})();
</script>`;
const output=html.replace('<html lang="th">','<html lang="th" data-login-mode="pin" data-owner-schema-v3="true" data-staff-policy="true" data-staff-options="true" data-sindy-deposits="true">').replace('</head>','<link rel="stylesheet" href="special-hours.css"><link rel="stylesheet" href="booking-timeline.css"><link rel="stylesheet" href="sindy-deposit.css"></head>').replace('<script src="app.js"></script>',boot+'<script src="app.js"></script>').replace('</body>','<script src="online-owner.js"></script><script src="special-hours.js"></script><script src="booking-timeline.js"></script><script src="sindy-deposit.js"></script>'+checks+'</body>');
writeFileSync('public/.v71-full-page-test.html',output);
