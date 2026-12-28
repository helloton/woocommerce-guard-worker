/** Abnormal orders */
import { describe, it } from 'vitest';
import { CUSTOMER, SESSION, STORE, expectPass, expectStop } from './support/store.js';

const CHECKOUT = '/?wc-ajax=checkout';
const ORDER = {
  billing_first_name: 'Ann',
  billing_city: 'Bangkok',
  billing_phone: '081',
  billing_email: 'a@b.com',
  billing_company: 'www.example.com',
  'woocommerce-process-checkout-nonce': 'abc',
};
const order = (changes = {}, headers = CUSTOMER) => ({ form: { ...ORDER, ...changes }, headers });

describe('orders that do not come from the checkout page', () => {
  it.each([
    ['no origin and no referrer', 'order-origin', CHECKOUT, order({}, { cookie: SESSION })],
    ['origin of another site', 'order-origin', CHECKOUT, order({}, { ...CUSTOMER, origin: 'https://evil.example' })],
    ['order behind a space in the address', 'order-origin', '/?%20wc-ajax=checkout', order({}, { cookie: SESSION })],
    ['order behind another action', 'order-origin', '/?wc-ajax=x&wc-ajax=checkout', order({}, { cookie: SESSION })],
    ['order action with a space', 'order-origin', '/?wc-ajax=%20checkout', order({}, { cookie: SESSION })],
    ['order action with a tag that WordPress removes', 'form-format', '/?wc-ajax=%3Cb%3Echeckout', order()],
    [
      'checkout without JavaScript, from another site',
      'order-origin',
      '/checkout/',
      { form: { ...ORDER, woocommerce_checkout_place_order: 'Place order' }, headers: { cookie: SESSION } },
    ],
    [
      'one-click checkout from another site',
      'order-origin',
      '/product/bag/',
      { form: { 'add-to-cart': '1', _yith_wocc_one_click: '1' } },
    ],
    ['no shopping session', 'order-session', CHECKOUT, order({}, { origin: STORE })],
    [
      'no security code of the checkout page',
      'order-nonce',
      CHECKOUT,
      order({ 'woocommerce-process-checkout-nonce': '' }),
    ],
  ])('%s', async (_, rule, path, options) => {
    await expectStop(rule, path, options);
  });

  it('a logged-in customer needs no shopping session cookie', async () => {
    await expectPass(CHECKOUT, order({}, { origin: STORE, cookie: 'wordpress_logged_in_abc=customer' }));
  });
});

describe('personal data', () => {
  it.each([
    ['link in a name', { billing_first_name: 'WIN http://spam.example' }],
    ['web address in a city', { billing_city: 'www.spam.example' }],
    ['HTML in a city', { billing_city: '<b>x' }],
    ['HTML in a company name', { billing_company: '<b>x' }],
    ['extra mail header', { billing_email: 'a@b.com\r\nBcc: c@d.com' }],
    ['name of 201 letters', { billing_first_name: 'x'.repeat(201) }],
    ['HTML in the note', { order_comments: 'open <a href="https://evil.example/">this</a>' }],
  ])('%s', async (_, changes) => {
    await expectStop('order-field', CHECKOUT, order(changes));
  });

  it('name of 200 letters is fine', async () => {
    await expectPass(CHECKOUT, order({ billing_first_name: 'x'.repeat(200) }));
  });

  it('is checked in the block checkout too', async () => {
    const json = { billing_address: { first_name: 'http://x' } };
    await expectStop('order-field', '/wp-json/wc/store/v1/checkout', { json, headers: CUSTOMER });
  });
});

describe('quantity', () => {
  it.each([
    ['negative', '/?wc-ajax=add_to_cart', { form: { product_id: '1', quantity: '-5' }, headers: CUSTOMER }],
    ['above the limit', '/?add-to-cart=12&quantity=1000', {}],
    ['in another notation', '/cart/', { form: { 'cart[a][qty]': '1e2', update_cart: '1' }, headers: CUSTOMER }],
    ['behind a space', '/cart/', { form: ' product_id=1&%20quantity=-5', headers: CUSTOMER }],
  ])('%s', async (_, path, options) => {
    await expectStop('order-quantity', path, options);
  });

  it('exactly the limit is fine', async () => {
    await expectPass('/?add-to-cart=12&quantity=999');
  });

  it('is free text in a form that has nothing to do with the cart', async () => {
    await expectPass('/contact/', { form: { quantity: 'about 20 bags' }, headers: CUSTOMER });
  });
});
