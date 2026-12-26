/** Payment gateways, stock systems and the web server must never be stopped, and nothing they send may change */
import { expect, it } from 'vitest';
import { SERVER_IP, expectPass, log } from './support/store.js';

const PAYMENT = {
  version: '7.0',
  merchant_id: '764',
  order_id: '0',
  currency: '764',
  amount: '000000499000',
  payment_status: '000',
  masked_pan: '411111XXXXXX1111',
  browser_info: 'Type=Chrome120;Name=Chrome;Ver=120.0',
  hash_value: 'ABC',
};

it.each([
  [
    '2C2P server result',
    '/checkout/order-received/1/?key=wc_order_a&wc-api=WC_Gateway_2c2p',
    { form: PAYMENT, country: 'SG' },
  ],
  [
    '2C2P browser return',
    '/checkout/order-received/1/?key=wc_order_a&wc-api=WC_Gateway_2c2p',
    { form: PAYMENT, headers: { origin: 'https://t.2c2p.com' } },
  ],
  [
    'PayPal result',
    '/wc-api/WC_Gateway_Paypal/',
    {
      form: { payment_status: 'Completed', address_street: '1 Main St\r\nApt 2', custom: '{"order_id":1}' },
      country: 'US',
    },
  ],
  [
    'PayPal result with old data',
    '/?wc-api=WC_Gateway_Paypal',
    { form: { custom: 'a:2:{i:0;i:12;i:1;s:12:"wc_order_abc";}' }, country: 'US' },
  ],
  [
    'stock system with a key in the address',
    '/wp-json/wc/v3/products/1?consumer_key=ck_1&consumer_secret=cs_1',
    { method: 'PUT', json: { description: '<style></style>' }, country: 'US' },
  ],
  [
    'stock system with a login header',
    '/wp-json/wc/v3/products/1',
    {
      method: 'PUT',
      json: { description: '<iframe></iframe>' },
      headers: { authorization: 'Basic eDp5' },
      country: 'US',
    },
  ],
  [
    'stock system that reads orders',
    '/wp-json/wc/v3/orders?search=a',
    { headers: { authorization: 'Basic eDp5' }, country: 'US' },
  ],
  [
    'program that sends JSON with a page view',
    '/wp-json/wc/v3/orders',
    { headers: { authorization: 'Basic eDp5', 'content-type': 'application/json', 'content-length': '2' } },
  ],
  [
    'program that hides the method and has a key',
    '/wp-json/wc/v3/orders/1?_method=PUT&consumer_key=ck_1',
    { json: { status: 'completed' }, headers: { 'x-http-method-override': 'PUT' }, country: 'US' },
  ],
  [
    'program that asks for its own account',
    '/wp-json/wp/v2/users/me?context=edit',
    { headers: { authorization: 'Basic eDp5' }, country: 'US' },
  ],
  [
    'WP-Cron of the web server',
    '/wp-cron.php?doing_wp_cron=1798270000.123',
    { form: '', ip: SERVER_IP, country: 'SG' },
  ],
  [
    'security tool of the web server',
    '/wp-json/wp-toolkit/api/v1/features/virtual-patches',
    { json: { rules: [{ match: '<script' }] }, ip: '2001:db8::10', country: 'SG' },
  ],
])('%s', async (_, path, options) => {
  await expectPass(path, options);
});

it('HTML in a payment result is recorded, and the result still arrives', async () => {
  const form = { ...PAYMENT, user_defined_1: '<style>x</style>', user_defined_2: '<form>' };
  await expectPass('/?wc-api=WC_Gateway_2c2p', { form, country: 'SG' });
  expect(log.warnings).toMatchObject([{ guard: 'would-block', rule: 'script-injection', field: 'user_defined_1' }]);
});
