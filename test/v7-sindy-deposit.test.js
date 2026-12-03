import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDeposit} from '../lib/sindy-deposit.js';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Bank and Assist cannot send deposit data',()=>{for(const staff of ['Bank','Assist']){assert.equal(normalizeDeposit(undefined,staff),undefined);assert.throws(()=>normalizeDeposit({status:'none',amount_satang:0},staff));}});
test('Sindy accepts none, pending, paid with optional slip',()=>{for(const d of [{status:'none',amount_satang:0},{status:'pending',amount_satang:50000},{status:'paid',amount_satang:50000}])assert.deepEqual(normalizeDeposit(d,'Sindy'),d);assert.equal(normalizeDeposit(undefined,'Sindy'),undefined);});
test('invalid amount, state and attachment rejected',()=>{for(const d of [{status:'pending',amount_satang:0},{status:'none',amount_satang:1},{status:'paid',amount_satang:0.5},{status:'other',amount_satang:1},{status:'paid',amount_satang:100000001},{status:'pending',amount_satang:1,slip_jpeg:'AAAA'},{status:'paid',amount_satang:1,slip_jpeg:'AAAA'},{status:'paid',amount_satang:1,remove_slip:'true'}])assert.throws(()=>normalizeDeposit(d,'Sindy'));});
test('JPEG envelope validation and explicit removal',()=>{const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');assert.equal(normalizeDeposit({status:'paid',amount_satang:50000,slip_jpeg:jpeg},'Sindy').slip_jpeg,jpeg);assert.throws(()=>normalizeDeposit({status:'paid',amount_satang:50000,slip_jpeg:jpeg,remove_slip:true},'Sindy'));assert.equal(normalizeDeposit({status:'pending',amount_satang:50000,remove_slip:true},'Sindy').remove_slip,true);});
test('private additive persistence, no public slip and feature disabled by default',()=>{const sql=read('db/v7-sindy-deposits.sql'),server=read('server.js');assert.match(sql,/ON DELETE CASCADE/);assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/REVOKE ALL ON FUNCTION.*FROM PUBLIC, anon, authenticated/);assert.match(sql,/staff IS DISTINCT FROM 'Sindy'/);assert.match(server,/process.env.SINDY_DEPOSITS === 'true'/);assert.match(server,/app.get\('\/owner\/deposits\/:id\/slip', owner,/);assert.match(server,/private, no-store/);});

test('Sindy service groups order color first, then straightening and treatment, no perm preset',()=>{
 const owner=read('public/online-owner.js'),special=read('public/special-hours.js');
 assert.match(owner,/sindyColorServices=\['ทำสีผม','ฟอกสีผม','เติมโคนสีผม','ไฮไลต์ผม','แก้ไขสีผม'\]/);
 assert.match(owner,/sindyCareServices=\['ยืดผม','ทำทรีตเมนต์'\]/);
 assert.match(owner,/group\('งานสีผม',sindyColorServices\),group\('ยืดและบำรุงผม',sindyCareServices\),other/);
 assert.match(special,/staffOptions\.staffServiceOptions\(staff\)/);
 assert.match(owner,/select\.value=value\?\(labels\.includes\(value\)\?value:'other'\):''/);
});
