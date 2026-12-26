/**
 * WordPress accepts most forms at every address, with or without JavaScript.
 * A rule that knows only the usual address could be avoided by sending the same form to another one.
 */
import { describe, it } from 'vitest';
import { AJAX, CUSTOMER, expectPass, expectStop } from './support/store.js';

const CART = { product_id: '1', quantity: '1', 'add-to-cart': '1' };
const LOGIN = { username: 'ann', password: 'secret', login: 'Log in' };
const SIGN_UP = { email: 'ann@example.com', register: 'Register' };
const LOST_PASSWORD = { user_login: 'ann', wc_reset_password: 'true' };

describe('the address of payment results takes no form of the store', () => {
  const addresses = [
    '/?wc-api=WC_Gateway_2c2p',
    '/shop/?a=1&wc%2Dapi=x',
    '/wc-api/WC_Gateway_2c2p/',
    '/checkout/order-received/1/?key=wc_order_a&wc-api=WC_Gateway_2c2p',
  ];
  const forms = {
    login: LOGIN,
    'sign-up': SIGN_UP,
    'lost password': LOST_PASSWORD,
    cart: CART,
    checkout: { billing_first_name: 'Ann', woocommerce_checkout_place_order: '1' },
    'payment link': { woocommerce_pay: '1' },
    'one-click checkout': { _yith_wocc_one_click: '1' },
  };
  const codes = {
    'no security code': {},
    'the new code': { 'woocommerce-login-nonce': 'x' },
    'the old code': { _wpnonce: 'x' },
  };

  it.each(Object.entries(forms))('%s', async (_, form) => {
    for (const address of addresses) {
      for (const code of Object.values(codes)) {
        const inAddress = new URLSearchParams([...Object.entries(code), ['b', '1']]);
        await expectStop('payment-result-misuse', address, { form: { ...form, ...code }, headers: CUSTOMER });
        await expectStop('payment-result-misuse', address, { files: Object.entries({ ...form, ...code }) });
        await expectStop('payment-result-misuse', address + (address.includes('?') ? '&' : '?') + inAddress, { form });
      }
    }
  });

  it('checkout in the background', async () => {
    await expectStop('payment-result-misuse', '/wc-api/x/?wc-ajax=checkout', { form: { a: '1' }, headers: CUSTOMER });
  });
});

/** Each request is one more way to do the same. They must share one limit. */
const LIMITS = [
  [
    'account-rate',
    10,
    [
      ['login on the account page', '/my-account/', { form: LOGIN }],
      ['login on another page', '/shop/', { form: LOGIN }],
      ['login on a page by number', '/?page_id=12', { form: LOGIN }],
      ['login with an upload form', '/', { files: Object.entries(LOGIN) }],
      ['login of WordPress', '/wp-login.php', { form: { log: 'ann', pwd: 'secret' } }],
      ['login with a plugin', AJAX, { form: { action: 'ajax_login', user: 'ann', user_pass: 'secret' } }],
      ['sign-up', '/my-account/', { form: SIGN_UP }],
      ['sign-up on another page', '/cart/', { form: SIGN_UP }],
      ['lost password', '/my-account/lost-password/', { form: LOST_PASSWORD }],
      ['lost password on another page', '/faq/', { form: LOST_PASSWORD }],
    ],
  ],
  [
    'form-rate',
    20,
    [
      ['coupon in the background', '/?wc-ajax=apply_coupon', { form: { coupon_code: 'A' } }],
      [
        'coupon in the cart',
        '/cart/',
        { form: { coupon_code: 'A', apply_coupon: 'Apply coupon', 'cart[a][qty]': '1' } },
      ],
      ['contact form in the background', '/wp-json/contact-form-7/v1/contact-forms/5/feedback', { form: { a: '1' } }],
      ['contact form on its page', '/contact/', { form: { _wpcf7: '5', 'your-email': 'a@b.com' } }],
      ['contact form on another page', '/robots.txt', { form: { _wpcf7: '5', 'your-email': 'a@b.com' } }],
      ['form of another plugin on its page', '/contact/', { form: { 'wpforms[id]': '7' } }],
      ['form of another plugin in the background', AJAX, { form: { action: 'wpforms_submit' } }],
      ['comment or review', '/wp-comments-post.php', { form: { comment: 'Nice', rating: '5' } }],
      ['order tracking', '/order-tracking/', { form: { orderid: '1', order_email: 'a@b.com' } }],
      ['order tracking with a link', '/order-tracking/?orderid=2&order_email=a@b.com', {}],
    ],
  ],
  [
    'order-rate',
    8,
    [
      ['checkout', '/?wc-ajax=checkout', { form: { _wpnonce: 'x' } }],
      ['checkout without JavaScript', '/checkout/', { form: { _wpnonce: 'x', woocommerce_checkout_place_order: '1' } }],
      ['payment link', '/checkout/order-pay/1/', { form: { woocommerce_pay: '1' } }],
      ['block checkout', '/wp-json/wc/store/v1/checkout', { json: { payment_method: 'bacs' } }],
      ['express checkout', '/?wc-ajax=wc_stripe_create_order', { form: { a: '1' } }],
      ['another express checkout', '/?wc-ajax=ppc-create-order', { json: { nonce: 'x' } }],
    ],
  ],
];

describe('all ways to send a form share one limit', () => {
  it.each(LIMITS)('%s', async (rule, limit, ways) => {
    // Start with each way in turn, so that each of them is once the one above the limit
    for (const [start, [, path, options]] of ways.entries()) {
      const visitor = { headers: CUSTOMER, ip: `198.51.100.${start}` };
      for (let i = 1; i <= limit; i++) {
        const [, otherPath, otherOptions] = ways[(start + i) % ways.length];
        await expectPass(otherPath, { ...otherOptions, ...visitor });
      }
      await expectStop(rule, path, { ...options, ...visitor });
      await expectPass(path, { ...options, ...visitor, ip: '203.0.113.' + start });
    }
  });

  it('does not count what only looks similar', async () => {
    const visitor = { headers: CUSTOMER, ip: '198.51.100.200' };
    const cart = { coupon_code: '', update_cart: 'Update cart', 'cart[a][qty]': '2' };
    for (let i = 0; i < 25; i++) {
      await expectPass('/cart/', { form: cart, ...visitor });
      await expectPass('/product/bag/', { form: CART, ...visitor });
      await expectPass('/order-tracking/?orderid=2', visitor);
      await expectPass(AJAX, { form: { action: 'newsletter', email: 'a@b.com', login: '' }, ...visitor });
    }
  });
});

describe('an express checkout', () => {
  it.each(['ppc-create-order', 'wc_stripe_create_order', 'wcpay_create_order'])(
    'must come from the store: %s',
    async (action) => {
      await expectStop('order-origin', '/?wc-ajax=' + action, { json: { nonce: 'x' } });
      await expectPass('/?wc-ajax=' + action, { json: { nonce: 'x' }, headers: CUSTOMER });
    },
  );
});
