// Optional standalone Apps Script. No customer contents read. Set private Script Properties:
// ADORE_BACKUP_FOLDER_ID, ADORE_BACKUP_ALERT_EMAIL. Install one hourly trigger only after approval.
function adoreBackupMonitor() {
  const p=PropertiesService.getScriptProperties();
  const id=p.getProperty('ADORE_BACKUP_FOLDER_ID'),email=p.getProperty('ADORE_BACKUP_ALERT_EMAIL');
  if(!id||!email)throw new Error('Configure monitor properties');
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))return;
  try {
    let newest=0,failed=false;
    try {
      const files=DriveApp.getFolderById(id).getFiles();
      while(files.hasNext()){
        const f=files.next();
        if(/^adore-bookings_\d{4}-\d{2}-\d{2}_[0-9]{6}\.json$/.test(f.getName())&&f.getSize()>0)
          newest=Math.max(newest,f.getDateCreated().getTime());
      }
    } catch(e){failed=true;}
    const now=Date.now();
    const stale=failed||!newest||newest>now+300000||now-newest>36*3600000;
    const previous=p.getProperty('ADORE_BACKUP_MONITOR_STATE');
    const next=stale?'STALE':'OK';
    if(stale&&previous!==next)MailApp.sendEmail(email,'Adore Hair backup warning','No recent non-empty daily JSON backup could be verified (36-hour threshold). Check the private backup folder and Apps Script executions.');
    if(!stale&&previous==='STALE')MailApp.sendEmail(email,'Adore Hair backup recovered','A recent non-empty daily JSON backup is visible. Verify content separately.');
    p.setProperty('ADORE_BACKUP_MONITOR_STATE',next);
  } finally { lock.releaseLock(); }
}
