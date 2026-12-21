// Klientens IP bak proxy. Azure App Service legger porten med i X-Forwarded-For, og da må porten fjernes,
// ellers får hvert forsøk sin egen «IP» og begrensningen per IP virker ikke.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normIp, clientIp } from '../server/ip.js';

test('normIp fjerner port, IPv6-klammer, sone og ::ffff:', () => {
  assert.equal(normIp('203.0.113.5:54321'), '203.0.113.5');
  assert.equal(normIp('[2001:db8::1]:54321'), '2001:db8::1');
  assert.equal(normIp('[2001:db8::1]'), '2001:db8::1');
  assert.equal(normIp('2001:db8::1'), '2001:db8::1');
  assert.equal(normIp('fe80::1%eth0'), 'fe80::1');
  assert.equal(normIp('::ffff:10.0.0.7'), '10.0.0.7');
  assert.equal(normIp(' 10.0.0.7 '), '10.0.0.7');
});

test('clientIp bak Azure App Service (X-Forwarded-For med port)', () => {
  assert.equal(clientIp('169.254.129.3', '203.0.113.5:54321', 1), '203.0.113.5');
  assert.equal(clientIp('169.254.129.3', '198.51.100.9:1111, 203.0.113.5:54321', 1), '203.0.113.5');
  assert.equal(clientIp('169.254.129.3', '[2001:db8::1]:443', 1), '2001:db8::1');
});
