/** V7 deposit backup companion. ADD to existing Apps Script as a separate file.
 * Existing BACKUP_TOKEN, FOLDER_ID, syncBookings and all archive files stay unchanged.
 * Run verifyDepositBackupV7() first after approved deployment; no Drive writes.
 * Run backupDepositsV7() manually only with permission to copy slips into the existing private folder.
 * Optional separate trigger is installed ONLY by installDepositBackupV7() after a complete backup.
 * No auto-deletion; no public links or customer names in filenames.
 */
function v7DepositRequest_(payload) {
 const token=(PropertiesService.getScriptProperties().getProperty('BACKUP_TOKEN')||'').trim();
 if(!/^[a-f0-9]{64}$/.test(token))throw Error('Invalid backup token');
 const response=UrlFetchApp.fetch('https://qrpfdioqwgmbddhcbywk.supabase.co/functions/v1/adore-deposit-backup-v7',{method:'post',contentType:'application/json',headers:{'x-backup-token':token},payload:JSON.stringify(payload),muteHttpExceptions:true,followRedirects:false});
 if(response.getResponseCode()!==200)throw Error('Deposit backup HTTP '+response.getResponseCode());
 return JSON.parse(response.getContentText());
}
function v7DepositHash_(bytes) {
 return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}
function v7DepositManifest_(){
 const s=v7DepositRequest_({action:'manifest'}),seen=new Set();
 if(s.schema_version!==7||!/^[a-f0-9]{64}$/.test(s.hash||'')||!Array.isArray(s.deposits))throw Error('Invalid deposit manifest');
 for(const d of s.deposits){
  if(typeof d.booking_id!=='string'||!/^[1-9][0-9]{0,18}$/.test(d.booking_id)||seen.has(d.booking_id)||!/^\d{4}-\d{2}-\d{2}$/.test(d.date||'')||!['none','pending','paid'].includes(d.status)||!Number.isSafeInteger(d.amount_satang)||d.amount_satang<0||d.amount_satang>100000000||(d.status==='none'?d.amount_satang!==0:d.amount_satang===0)||!(d.slip_sha256===null||(d.status==='paid'&&/^[a-f0-9]{64}$/.test(d.slip_sha256))))throw Error('Invalid deposit row');
  seen.add(d.booking_id);
 }
 return s;
}
function verifyDepositBackupV7(){
 const s=v7DepositManifest_();
 console.log('V7 manifest valid. Rows: '+s.deposits.length+'; slips: '+s.deposits.filter(d=>d.slip_sha256).length);
}
function v7DepositFindVerified_(folder,name,hash){
 const it=folder.getFilesByName(name);
 if(!it.hasNext())return false;
 const file=it.next();
 if(it.hasNext()||v7DepositHash_(file.getBlob().getBytes())!==hash)throw Error('Existing deposit evidence failed integrity check');
 return true;
}
function backupDepositsV7(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
  const props=PropertiesService.getScriptProperties(),folderId=props.getProperty('FOLDER_ID');
  if(!folderId)throw Error('Existing backup folder not configured');
  const root=DriveApp.getFolderById(folderId);
  if(root.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Backup folder must not be shared publicly or by link');
  const list=root.getFoldersByName('Sindy Deposit Evidence V7');
  const folder=list.hasNext()?list.next():root.createFolder('Sindy Deposit Evidence V7');
  if(list.hasNext()||folder.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('Deposit backup folder is ambiguous or not private');
  const s=v7DepositManifest_();
  let uploaded=0;
  const manifestRows=[];
  for(const d of s.deposits){
   let filename=null;
   if(d.slip_sha256){
    filename='slip-'+d.booking_id+'-'+d.slip_sha256+'.jpg';
    if(!v7DepositFindVerified_(folder,filename,d.slip_sha256)){
     if(uploaded>=25){console.log('V7 partial batch saved; manifest not committed');return;}
     const x=v7DepositRequest_({action:'slip',booking_id:d.booking_id,sha256:d.slip_sha256});
     if(x.booking_id!==d.booking_id||x.sha256!==d.slip_sha256||typeof x.jpeg!=='string'||x.jpeg.length>682668)throw Error('Invalid slip response');
     const bytes=Utilities.base64Decode(x.jpeg);
     if(bytes.length>512000||v7DepositHash_(bytes)!==d.slip_sha256)throw Error('Slip checksum mismatch');
     folder.createFile(Utilities.newBlob(bytes,'image/jpeg',filename));
     if(!v7DepositFindVerified_(folder,filename,d.slip_sha256))throw Error('Slip write verification failed');
     uploaded++;
    }
   }
   manifestRows.push(Object.assign({},d,{filename}));
  }
  // No manifest committed unless every referenced image exists and is verified.
  if(v7DepositManifest_().hash!==s.hash)throw Error('Source changed during backup; retry');
  const name='adore-deposits-v7-'+s.hash+'.json';
  const manifest=JSON.stringify({schema_version:7,hash:s.hash,deposits:manifestRows});
  const files=folder.getFilesByName(name);
  if(files.hasNext()){const f=files.next();if(files.hasNext()||f.getBlob().getDataAsString()!==manifest)throw Error('Existing manifest mismatch');}
  else folder.createFile(Utilities.newBlob(manifest,'application/json',name));
  props.setProperties({V7_DEPOSIT_LAST_HASH:s.hash,V7_DEPOSIT_LAST_SUCCESS:new Date().toISOString()});
  console.log('V7 complete. Rows: '+manifestRows.length+'; new slips: '+uploaded);
 }finally{lock.releaseLock();}
}
function installDepositBackupV7(){
 backupDepositsV7();
 const p=PropertiesService.getScriptProperties(),s=v7DepositManifest_();
 if(p.getProperty('V7_DEPOSIT_LAST_HASH')!==s.hash)throw Error('Complete a verified backup before installing trigger');
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='backupDepositsV7'))
  ScriptApp.newTrigger('backupDepositsV7').timeBased().everyMinutes(15).create();
}
function stopDepositBackupV7(){
 ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='backupDepositsV7').forEach(t=>ScriptApp.deleteTrigger(t));
}
