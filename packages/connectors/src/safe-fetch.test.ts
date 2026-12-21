import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { assertPublicUrl, isPrivateAddress, safeGetText } from './safe-fetch';

test('links that point inside the network are refused', () => {
  for (const u of [
    'http://localhost/x', 'http://127.0.0.1', 'http://10.1.2.3', 'http://192.168.0.1', 'http://172.20.0.1',
    'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[fd00::1]/',
    'http://2130706433/', 'http://0x7f.1/', 'http://db.internal/', 'http://localhost./', 'file:///etc/passwd', 'http://user:pw@example.com/',
  ]) assert.throws(() => assertPublicUrl(u), Error, u);
  assert.equal(assertPublicUrl('https://boards.greenhouse.io/acme/jobs/1').hostname, 'boards.greenhouse.io');
});

test('addresses are classified after DNS as well', () => {
  for (const ip of ['::ffff:7f00:1', '::ffff:10.0.0.1', '100.64.0.1', '0.0.0.0', 'not-an-ip']) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
});

test('a local server is never contacted', async () => {
  let hits = 0;
  const server = createServer((_q, s) => (hits++, s.end('secret')));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  await assert.rejects(safeGetText(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`));
  assert.equal(hits, 0);
  server.close();
});
