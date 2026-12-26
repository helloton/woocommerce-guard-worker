/** Real customers and search engines must never be stopped, and nothing they send may change */
import { describe, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import { AJAX, CUSTOMER, STORE, THAI_NAME, expectPass } from './support/store.js';

const CHECKOUT = {
  billing_first_name: THAI_NAME,
  billing_last_name: "O'Neil-Smith",
  billing_company: 'A & B Trading Co., Ltd.',
  billing_country: 'TH',
  billing_address_1: '99/1 Soi Sukhumvit 21 (Asok) https://maps.app.goo.gl/AbCd123',
  billing_address_2: 'Floor 2, room 36..37',
  billing_city: 'Watthana',
  billing_state: 'TH-10',
  billing_postcode: '10110',
  billing_phone: '+66 81-234-5678',
  billing_email: 'a.b+c@example.co.th',
  order_comments:
    'Black please (select 2 colors) through the payment system (2C2P) <3 if sold out; Western Union, please select black',
  payment_method: '2c2p',
  terms: 'on',
  'woocommerce-process-checkout-nonce': 'abc123',
  _wp_http_referer: '/?wc-ajax=update_order_review',
};

const CONTACT = [
  ['_wpcf7', '5'],
  ['your-name', THAI_NAME],
  ['your-email', 'a@b.com'],
  ['your-message', 'I like it <3 see https://example.com/a?b=1\nprice 1,000 (each) and size = M'],
];

const SLIP = [
  ['seed_confirm_nonce', 'x'],
  ['_wp_http_referer', '/confirm-payment/'],
  ['action', 'seed_confirm'],
  ['seed-confirm-name', THAI_NAME],
  ['seed-confirm-amount', '4,990.00'],
  ['seed-confirm-optional-information', 'paid (KBank)'],
];

describe('page views', () => {
  it.each([
    ['home', '/'],
    ['product', '/product/bag/'],
    ['address in Thai', '/product/%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B9%80%E0%B8%9B%E0%B9%8B%E0%B8%B2/'],
    [
      'Facebook ad',
      '/product/bag/?fbclid=IwAR0abc_def-123&utm_source=facebook&utm_campaign=%E0%B8%A5%E0%B8%94%7C2026&utm_content=%7B%7Bad.name%7D%7D',
    ],
    ['Google ad', '/shop/?gclid=CjwKCAjw_abc&gad_source=1&utm_term=select%20bag%20from%20italy'],
    ['search in Thai', '/?s=%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B9%80%E0%B8%9B%E0%B9%8B%E0%B8%B2&post_type=product'],
    ['search with quotes', '/?s=' + encodeURIComponent('men\'s bag & belt "brown"')],
    [
      'product filter',
      '/product-category/bags/?yith_wcan=1&filter_color=black%2Cbrown&query_type_color=or&min_price=100&product_order=desc',
    ],
    ['static file', '/favicon.ico'],
    ['static file with version', '/wp-includes/js/jquery/jquery.min.js?ver=3.6.0'],
    ['REST API start page', '/wp-json/'],
    ['posts of an author by name', '/blog/?author=ann'],
    ['address with a space', '/product/bag%20one/'],
  ])('%s', async (_, path) => {
    await expectPass(path);
  });

  it('HEAD request', async () => {
    await expectPass('/shop/', { method: 'HEAD' });
  });

  it('request that says it has no content', async () => {
    await expectPass('/shop/', { headers: { 'content-length': '0' } });
  });

  it('visitor without connection data', async () => {
    await expectPass('/?a=1', { cf: undefined, ip: '' });
  });
});

describe('shopping', () => {
  it.each([
    ['checkout', '/?wc-ajax=checkout', { form: CHECKOUT, headers: CUSTOMER }],
    ['checkout from abroad', '/?wc-ajax=checkout', { form: CHECKOUT, headers: CUSTOMER, country: 'US' }],
    ['checkout as an upload form', '/?wc-ajax=checkout', { files: Object.entries(CHECKOUT), headers: CUSTOMER }],
    [
      'checkout without JavaScript',
      '/checkout/',
      { form: { ...CHECKOUT, woocommerce_checkout_place_order: '1' }, headers: CUSTOMER },
    ],
    [
      'checkout with a hidden origin',
      '/?wc-ajax=checkout',
      { form: CHECKOUT, headers: { ...CUSTOMER, origin: 'null' } },
    ],
    [
      'payment link',
      '/checkout/order-pay/12/?pay_for_order=true&key=wc_order_a',
      { form: { woocommerce_pay: '1', payment_method: 'bacs' }, headers: { origin: STORE } },
    ],
    [
      'update of the order review',
      '/?wc-ajax=update_order_review',
      { form: { security: 'x', post_data: new URLSearchParams(CHECKOUT).toString() }, headers: CUSTOMER },
    ],
    ['cart fragments', '/?wc-ajax=get_refreshed_fragments', { form: { time: '1798270000000' }, headers: CUSTOMER }],
    [
      'add to cart',
      '/product/bag/',
      { form: { quantity: '2', 'add-to-cart': '123', attribute_pa_color: 'black' }, headers: CUSTOMER },
    ],
    [
      'add to cart as an upload form',
      '/product/bag/',
      {
        files: [
          ['quantity', '1'],
          ['add-to-cart', '55'],
          ['variation_id', '56'],
        ],
        headers: CUSTOMER,
      },
    ],
    [
      'add to cart in the background',
      '/?wc-ajax=add_to_cart',
      { form: { product_sku: '', product_id: '123', quantity: '1' }, headers: CUSTOMER },
    ],
    [
      'update of the cart',
      '/cart/',
      { form: { 'cart[abc123][qty]': '3', 'cart[def456][qty]': '0', update_cart: 'Update cart' }, headers: CUSTOMER },
    ],
    ['empty quantity', '/product/bag/', { form: { quantity: '', 'add-to-cart': '123' }, headers: CUSTOMER }],
    [
      'one-click checkout',
      '/product/bag/',
      { form: { quantity: '1', 'add-to-cart': '123', _yith_wocc_one_click: 'is_one_click' }, headers: CUSTOMER },
    ],
    [
      'product form without one-click',
      '/product/bag/',
      { form: { quantity: '1', 'add-to-cart': '123', _yith_wocc_one_click: '' }, headers: CUSTOMER },
    ],
    ['coupon', '/?wc-ajax=apply_coupon', { form: { security: 'x', coupon_code: 'NEWYEAR2027' }, headers: CUSTOMER }],
    [
      'coupon in the cart',
      '/cart/',
      {
        form: { 'cart[abc123][qty]': '1', coupon_code: 'NEWYEAR2027', apply_coupon: 'Apply coupon', _wpnonce: 'x' },
        headers: CUSTOMER,
      },
    ],
    [
      'express checkout',
      '/?wc-ajax=ppc-create-order',
      { json: { nonce: 'x', bn_code: '', payer: null, context: 'checkout' }, headers: CUSTOMER },
    ],
    [
      'block checkout',
      '/wp-json/wc/store/v1/checkout',
      {
        json: { billing_address: { first_name: 'A', phone: '081' }, extensions: null, items: [1, 2] },
        headers: CUSTOMER,
      },
    ],
  ])('%s', async (_, path, options) => {
    await expectPass(path, options);
  });
});

describe('accounts and forms', () => {
  it.each([
    [
      'login with an unusual password',
      '/my-account/',
      {
        form: {
          username: 'a@b.com',
          password: "<script>' or 1=1--",
          rememberme: 'forever',
          'woocommerce-login-nonce': 'x',
          _wp_http_referer: '/my-account/',
          login: 'Log in',
        },
        headers: CUSTOMER,
      },
    ],
    [
      'sign-up with an unusual password',
      '/my-account/',
      {
        form: { email: 'a@b.com', password: '../../sleep(5)', 'woocommerce-register-nonce': 'x', register: 'Register' },
        headers: CUSTOMER,
      },
    ],
    [
      'lost password',
      '/my-account/lost-password/',
      {
        form: { user_login: 'a@b.com', wc_reset_password: 'true', 'woocommerce-lost-password-nonce': 'x' },
        headers: CUSTOMER,
      },
    ],
    [
      'order tracking',
      '/order-tracking/',
      {
        form: { orderid: '#1024', order_email: 'a@b.com', track: 'Track', 'woocommerce-order-tracking-nonce': 'x' },
        headers: CUSTOMER,
      },
    ],
    ['sign-up as a customer', '/my-account/', { form: { role: 'customer' }, headers: CUSTOMER }],
    [
      'Facebook pixel event',
      AJAX,
      {
        form: {
          action: 'pys_api_event',
          event: 'ViewContent',
          'data[content_name]': 'Bag "Alfonso" 12" (Brown)',
          'data[event_url]': STORE + '/product/x/?utm_source=a&utm_medium=b',
        },
        headers: CUSTOMER,
      },
    ],
    [
      'Avada subscribe form',
      AJAX,
      {
        form: {
          action: 'fusion_form_submit_form_to_database',
          formData: 'email=a%40b.com&nonce=abc',
          field_labels: '{"email":"Email"}',
        },
        headers: CUSTOMER,
      },
    ],
    [
      'live search',
      AJAX,
      { form: { action: 'live_search_retrieve_posts', search: THAI_NAME, perPage: '100' }, headers: CUSTOMER },
    ],
    [
      'Instagram feed',
      AJAX,
      { form: { action: 'sbi_load_more_clicked', offset: '12', atts: '{"num":"12","cols":"6"}' }, headers: CUSTOMER },
    ],
    ['contact form', '/wp-json/contact-form-7/v1/contact-forms/5/feedback', { files: CONTACT, headers: CUSTOMER }],
    [
      'payment slip form without a file',
      '/wp-admin/admin-post.php',
      { files: [...SLIP, ['slip', '', '']], headers: CUSTOMER },
    ],
    [
      'payment slip as PDF',
      AJAX,
      {
        files: [
          ['action', 'seed_comfirm_submit'],
          ['file', randomBytes(20000), 'slip.pdf'],
        ],
        headers: CUSTOMER,
      },
    ],
    [
      'payment slip of 5 MB',
      '/wp-admin/admin-post.php',
      { files: [...SLIP, ['slip', randomBytes(5 * 1048576), 'slip 1.JPG']], headers: CUSTOMER },
    ],
    [
      'beacon with plain text',
      '/',
      { raw: 'visible for 12 seconds', type: 'text/plain;charset=UTF-8', headers: CUSTOMER },
    ],
    ['form with Thai field names', AJAX, { form: { [THAI_NAME]: THAI_NAME }, headers: CUSTOMER }],
    ['form with a name that starts like JSON', AJAX, { form: '[0]=a&{b}=c', headers: CUSTOMER }],
    [
      'photo with a Thai name and signs',
      AJAX,
      { files: [['slip', 'x', `${THAI_NAME} (1) %22A&B%22 #2.JPG`]], headers: CUSTOMER },
    ],
    ['form without content', AJAX, { form: '', headers: CUSTOMER }],
    ['request without content', AJAX, { method: 'POST', headers: CUSTOMER }],
  ])('%s', async (_, path, options) => {
    await expectPass(path, options);
  });
});
