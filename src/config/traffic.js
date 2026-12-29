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

/** Files that take background requests, from visitors too */
export const BACKGROUND = ['*/admin-ajax.php*', '*/admin-post.php*'];

/** Files of wp-admin that ask for a login. The others are for background requests, the login page and updates. */
export const STAFF_FILES =
  /^\/+wp-admin\/+(?!(admin-(ajax|post)|load-(styles|scripts)|install|setup-config|upgrade)\.php)[^.]*(\.php|$)/i;
export const LOGIN_PAGE = /^\/+wp-login\.php/i;

/** What a link from outside may say to a page of wp-admin. Everything else could be a command. */
export const PAGE_FIELDS = new Set([
  ...['page', 'path', 'tab', 'section', 'view', 'lang', 'message', 'updated', 'settings-updated'], // the page and its parts
  ...['post', 'post_type', 'post_status', 'taxonomy', 'tag_id', 'term', 'user_id', 'id', 'item', 'c', 'p'], // an entry
  ...['s', 'm', 'cat', 'orderby', 'order', 'paged', 'mode', 'type', 'report', 'range', 'start_date', 'end_date'], // a list
  ...['adminhash', 'newuseremail'], // a new mail address, from a mail of WordPress
  ...['force-check', 'wpcode-safe-mode'], // typed by hand, to look for updates or after a mistake in a snippet
  // The answer of a login somewhere else, for example at Google
  ...['code', 'state', 'scope', 'authuser', 'prompt', 'hd', 'iss', 'session_state', 'error', 'error_description'],
]);
