import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const source=readFileSync(new URL('../maintenance/backup-monitor.gs',import.meta.url),'utf8');
test('backup monitor warns once, recovers, ignores invalid files',()=>{
  const now=Date.UTC(2030,0,3,12),props=new Map([['ADORE_BACKUP_FOLDER_ID','fixture-folder'],['ADORE_BACKUP_ALERT_EMAIL','fixture@example.invalid']]),sent=[];
  let files=[],unlocked=0;
  const file=(name,size,age)=>({getName:()=>name,getSize:()=>size,getDateCreated:()=>new Date(now-age)});
  const ctx={Date:class extends Date {static now(){return now;}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>unlocked++})},DriveApp:{getFolderById:()=>({getFiles:()=>{let i=0;return {hasNext:()=>i<files.length,next:()=>files[i++]};}})},MailApp:{sendEmail:(...a)=>sent.push(a)}};
  const run=()=>runInNewContext(source+'\nadoreBackupMonitor();',ctx);
  files=[file('adore-bookings_2030-01-03_120000.json',0,0),file('unrelated.json',9,0)];
  run();run();assert.equal(sent.length,1);assert.match(sent[0][1],/warning/);
  files=[file('adore-bookings_2030-01-03_120000.json',9,1000)];
  run();run();assert.equal(sent.length,2);assert.match(sent[1][1],/recovered/);
  files=[file('adore-bookings_2030-01-01_000000.json',9,37*3600000)];
  run();assert.equal(sent.length,3);assert.equal(unlocked,5);
});
