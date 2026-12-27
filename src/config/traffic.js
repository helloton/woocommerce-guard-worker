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
    { method: 'POST', query: { 'wc-ajax': ['ppc-create-order', 'wc_stripe_create_order', 'wcpay_create_order'] } }, // express checkout
  ],
};

/** Payment results that gateways send back. HTML in them is only recorded, so a real payment is never lost. */
export const PAYMENT_RESULT = [{ query: { 'wc-api': '*' }, not: { path: '/wp-*' } }, { path: '/wc-api/*' }];

/** Results for the plugin of 2C2P. It drops unusual characters from its name, so 2c.2p is the same. */
export const RESULT_2C2P = [
  { field: { 'wc-api': '*2*c*2*p*', order_id: '*', merchant_id: '*' } },
  { path: '*/wc-api/*2*c*2*p*', field: { order_id: '*', merchant_id: '*' } },
];

/** Parts of the REST API where WordPress and WooCommerce always ask for a login or a key before they change anything */
const REST_API = /^(\/[\w-]+)?\/wp-json\/(wc\/v\d|wc-(admin|analytics)\/|wp\/v2\/)/i;

/** Programs with an API key, such as a stock system. PHP does not turn JSON into form fields. */
export const API_CLIENT = [
  { type: 'application/json', path: REST_API, header: { authorization: '*' } },
  { type: 'application/json', path: REST_API, query: { '*consumer_key': '*' } },
];
