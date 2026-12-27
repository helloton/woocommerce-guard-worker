/** Limits and confirmed logins are kept in the cache of Cloudflare. Only these tests use the real one, because it is slow. */
import { beforeEach, expect, it } from 'vitest';
import { AJAX, CUSTOMER, STAFF, expectPass, expectStop, newIp, wordpress } from './support/store.js';

beforeEach(() => {
  caches.open.mockRestore();
});

it('counts for a minute, for each visitor and each limit', async () => {
  const order = { form: { 'woocommerce-process-checkout-nonce': 'abc' }, headers: CUSTOMER, ip: newIp() };
  for (let i = 0; i < 8; i++) await expectPass('/?wc-ajax=checkout', order);
  await expectStop('order-rate', '/?wc-ajax=checkout', order);
  await expectPass('/?wc-ajax=checkout', { ...order, ip: newIp() });
  await expectPass('/?wc-ajax=apply_coupon', { ...order, form: { coupon_code: 'A' } });
});

it('remembers staff', async () => {
  const save = { form: { action: 'some_plugin_save', text: '<script>' }, headers: STAFF };
  for (let i = 0; i < 3; i++) await expectPass(AJAX, save);
  expect(wordpress.staffChecks).toEqual(['profile']);
});
