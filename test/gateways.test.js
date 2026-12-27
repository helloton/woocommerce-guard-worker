/** Payment gateways, stock systems and the web server must never be stopped, and nothing they send may change. For 2C2P see payments.test.js. */
import { it } from 'vitest';
import { SERVER_IP, expectPass } from './support/store.js';

it.each([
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
      json: { description: '<iframe></iframe> [gallery ids="1,2"]' },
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
