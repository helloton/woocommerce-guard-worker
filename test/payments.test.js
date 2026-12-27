/** Payment results of 2C2P. A forged one would cancel an order, and a real one must never be lost. */
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.js';
import {
  ACTION,
  AJAX,
  CUSTOMER,
  SITES,
  STORE,
  expectPass,
  expectStop,
  log,
  newIp,
  send,
  wordpress,
} from './support/store.js';

const ADDRESS = '/checkout/order-received/57/?key=wc_order_Ab3&wc-api=WC_Gateway_2c2p';
const RESULT = {
  version: '7.0',
  merchant_id: '764',
  order_id: '57',
  invoice_no: '57',
  amount: '000000499000',
  payment_status: '000',
  masked_pan: '411111XXXXXX1111',
  browser_info: 'Type=Chrome120;Name=Chrome;Ver=120.0',
  hash_value: 'ABC',
};
const SERVER = { form: RESULT, country: 'SG' };
const FORGED = { form: { order_id: '57', merchant_id: '1' }, country: 'SG' };

beforeEach(() => {
  wordpress.orders = {
    57: { key: 'wc_order_Ab3', status: 'waiting' },
    58: { key: 'wc_order_Cd4', status: 'waiting' },
  };
});

describe('a real result', () => {
  it('arrives from the server of the gateway', async () => {
    await expectPass(ADDRESS, SERVER);
    expect(wordpress.orderChecks).toEqual(['/checkout/order-pay/57/?key=wc_order_Ab3']);
  });

  it('arrives from the browser of the customer, after the server has changed the order', async () => {
    wordpress.orders[57].status = 'being packed';
    await expectPass(ADDRESS, { form: RESULT, headers: { origin: 'https://t.2c2p.com' } });
    expect(wordpress.orderChecks).toHaveLength(2);
  });

  it('arrives when all of it is in the address', async () => {
    await expectPass(`${ADDRESS}&${new URLSearchParams(RESULT)}`, { country: 'SG' });
  });

  it('arrives at a checkout in another folder, and without the last slash', async () => {
    await expectPass(ADDRESS.replace('/checkout/', '/th/pay/').replace('57/', '57'), SERVER);
    expect(wordpress.orderChecks).toEqual(['/th/pay/order-pay/57/?key=wc_order_Ab3']);
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new Error('timeout'))],
    ['fails', () => new Response('<h1>Error</h1>', { status: 500 })],
  ])('arrives when the page of the order %s', async (_, answer) => {
    wordpress.answers['/checkout/order-pay/57/'] = answer;
    await expectPass(ADDRESS, SERVER);
  });

  it('with HTML is recorded and still arrives', async () => {
    const form = { ...RESULT, user_defined_1: '<style>x</style>', user_defined_2: '<form>' };
    await expectPass(ADDRESS, { form, country: 'SG' });
    expect(log.warnings).toMatchObject([{ guard: 'would-block', rule: 'script-injection', field: 'user_defined_1' }]);
  });

  it('arrives when the gateway hangs up before the store has answered', async () => {
    const ctx = createExecutionContext();
    const waitUntil = vi.spyOn(ctx, 'waitUntil');
    const body = new URLSearchParams(RESULT).toString();
    const headers = { 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(body.length) };

    worker.fetch(new Request(STORE + ADDRESS, { method: 'POST', body, headers }), { SITES }, ctx);
    await waitOnExecutionContext(ctx);
    expect(wordpress.requests).toMatchObject([{ method: 'POST', path: ADDRESS }]);

    await worker.fetch(new Request(STORE + '/shop/'), { SITES }, ctx);
    expect(waitUntil).toHaveBeenCalledOnce();
  });

  it('that is cut off changes nothing', async () => {
    const headers = { 'content-length': '500' };
    await expect(send(ADDRESS, { ...SERVER, headers })).rejects.toThrow();
    expect(wordpress.requests).toEqual([]);
  });

  it('of another gateway is not checked, even with the same field names', async () => {
    await expectPass('/?wc-api=WC_Gateway_PayHere', { form: { merchant_id: '12', order_id: '57' }, country: 'LK' });
    expect(wordpress.orderChecks).toEqual([]);
  });
});

describe('a forged result', () => {
  it.each([
    ['at the published address', '/?wc-api=WC_Gateway_2c2p', FORGED],
    ['at the other address of WooCommerce', '/wc-api/WC_Gateway_2c2p/', FORGED],
    ['on any page', '/shop/wc-api/wc_gateway_2c2p', FORGED],
    ['with everything in the address', '/?wc-api=wc_gateway_2c2p&order_id=57&merchant_id=1', {}],
    ['with everything in the form', '/', { form: { ...FORGED.form, 'wc-api': 'WC_Gateway_2c2p' } }],
    ['with a name from which WooCommerce drops a character', '/?wc-api=WC_Gateway_2c.2p', FORGED],
    ['with hidden encoding', '/?wc%2Dapi=WC_Gateway_%32c2p', FORGED],
    [
      'behind a background request',
      `${AJAX}?action=${ACTION}&wc-api=WC_Gateway_2c2p`,
      { ...FORGED, headers: CUSTOMER },
    ],
    ['without a key', '/checkout/order-received/57/?wc-api=WC_Gateway_2c2p', FORGED],
    ['with a key that is none', ADDRESS.replace('wc_order_Ab3', 'x%26'), FORGED],
    ['with two keys', ADDRESS + '&key=wc_order_Ab3', FORGED],
    ['with the address of another order', ADDRESS, { form: { order_id: '58', merchant_id: '1' } }],
    ['with two orders', ADDRESS + '&order_id=57', { form: { order_id: '58', merchant_id: '1' } }],
    ['with a list of orders', ADDRESS, { form: { 'order_id[]': '58', merchant_id: '1' } }],
  ])('%s', async (_, path, options) => {
    await expectStop('payment-forgery', path, options);
    expect(wordpress.orderChecks).toEqual([]);
  });

  it('with a made-up key, because WooCommerce does not know it', async () => {
    await expectStop('payment-forgery', ADDRESS.replace('Ab3', 'made_up'), FORGED);
    expect(wordpress.orderChecks).toEqual([
      '/checkout/order-pay/57/?key=wc_order_made_up',
      '/checkout/order-pay/57/?key=none',
    ]);
  });

  it('with a made-up key, for an order that is already paid', async () => {
    wordpress.orders[57].status = 'being packed';
    await expectStop('payment-forgery', ADDRESS.replace('Ab3', 'made_up'), FORGED);
  });

  it('cannot keep the store busy', async () => {
    const ip = newIp();
    for (let i = 0; i < 30; i++) await expectStop('payment-forgery', '/?wc-api=WC_Gateway_2c2p', { ...FORGED, ip });
    const { status } = await expectStop('payment-rate', ADDRESS, { ...FORGED, ip });
    expect(status).toBe(429);
  });
});
