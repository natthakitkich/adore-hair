import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTrustedProxies } from '../lib/trusted-proxy.js';

test('proxy trust defaults to disabled',()=>{
  assert.equal(parseTrustedProxies(),false);
  assert.equal(parseTrustedProxies('  '),false);
});
test('explicit IPv4/IPv6 addresses and narrow networks accepted',()=>{
  assert.deepEqual(parseTrustedProxies('192.0.2.4, 192.0.2.0/24, 2001:db8::/64, 192.0.2.4'),['192.0.2.4','192.0.2.0/24','2001:db8::/64']);
});
test('unsafe and malformed proxy configurations rejected',()=>{
  for(const value of ['true','1','loopback','uniquelocal','0.0.0.0/0','::/0','10.0.0.0/8','2001:db8::/32','192.0.2.0/33','192.0.2.0/','::1%lo','127.0.0.1,','127.0.0.1/24/32']){
    assert.throws(()=>parseTrustedProxies(value),Error,value);
  }
});
