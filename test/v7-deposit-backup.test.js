import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../backup/Adore_Deposit_Backup_v7.gs',import.meta.url),'utf8');
const valid={schema_version:7,hash:'a'.repeat(64),deposits:[{booking_id:'1',date:'2027-01-02',status:'paid',amount_satang:50000,slip_sha256:'b'.repeat(64)}]};
function check(s){const ctx=vm.createContext({});vm.runInContext(script,ctx);ctx.v7DepositRequest_=()=>s;return vm.runInContext('v7DepositManifest_()',ctx);}
test('backup manifest validation accepts only valid statuses, IDs and evidence',()=>{assert.equal(check(valid).deposits.length,1);assert.throws(()=>check({...valid,deposits:[valid.deposits[0],valid.deposits[0]]}));assert.throws(()=>check({...valid,deposits:[{...valid.deposits[0],status:'pending'}]}));assert.throws(()=>check({...valid,deposits:[{...valid.deposits[0],booking_id:'../1'}]}));});
test('backup companion has no automatic activation or deletion of archived evidence',()=>{assert.doesNotMatch(script,/setTrashed\(|setSharing\(|deleteFile\(/);assert.match(script,/folder\.getSharingAccess\(\)!==DriveApp\.Access\.PRIVATE/);assert.match(script,/Source changed during backup; retry/);assert.match(script,/backupDepositsV7'\)\.timeBased\(\)\.everyMinutes\(15\)/);});
