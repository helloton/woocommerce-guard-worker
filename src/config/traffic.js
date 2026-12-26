/** How to recognise special kinds of traffic. Written like the match of a rule, see docs/rules.md. */

/** Requests that place an order. A rule can use the kind, for example { order: 'classic' }, or any kind with { order: true }. */
export const ORDERS = {
  classic: [
    { method: 'POST', query: { 'wc-ajax': 'checkout' } },
    { body: { woocommerce_checkout_place_order: '*' } }, // checkout without JavaScript
  ],
  block: { method: 'POST', path: '*/wp-json/wc/store*/checkout*' },
  direct: [
    { body: { woocommerce_pay: '*' } }, // payment link of an existing order
    { body: { _yith_wocc_one_click: /./ } }, // YITH One-Click Checkout
  ],
};

/** Payment results that gateways send back. Suspicious text in them is only recorded, so a real payment is never lost. */
export const PAYMENT_RESULT = [{ query: { 'wc-api': '*' }, not: { path: '/wp-*' } }, { path: '/wc-api/*' }];

const REST_API = ['*/wp-json/wc/v*', '*/wp-json/wc-*', '*/wp-json/wp/v2*'];

/** Programs with an API key, such as a stock system. WooCommerce checks the key, and PHP does not turn JSON into form fields. */
export const API_CLIENT = [
  { type: 'application/json', path: REST_API, header: { authorization: '*' } },
  { type: 'application/json', path: REST_API, query: { '*consumer_key': '*' } },
];
