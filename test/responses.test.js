/** What a visitor sees after a request was stopped, and what the owner of the store finds in the log */
import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { ACTION, AJAX, CUSTOMER, STORE, expectStop, log, newIp, send, wordpress } from './support/store.js';

const SECURITY =
  'This request was stopped by our security check. Please review your details and try again, or contact us.';

describe('format', () => {
  it('the checkout page gets the error in the form that WooCommerce shows', async () => {
    const { status, text, headers } = await send('/?wc-ajax=checkout', {
      form: { a: '1' },
      headers: { origin: STORE },
    });
    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(JSON.parse(text)).toEqual({
      result: 'failure',
      messages:
        '<ul class="woocommerce-error" role="alert"><li>This checkout page has expired. Please reload the page and try again.<br>Ref: abc123</li></ul>',
      refresh: false,
      reload: false,
    });
  });

  it.each([
    ['background request', AJAX + '?action=duplicator_download'],
    ['shop action', '/?wc-ajax=get_x&s=%3Cscript%3E'],
    ['REST API', '/wp-json/x?s=%3Cscript%3E'],
  ])('%s gets JSON', async (_, path) => {
    const { status, text, headers } = await send(path);
    expect(status).toBe(403);
    expect(headers.get('content-type')).toContain('application/json');
    expect(JSON.parse(text)).toEqual({ success: false, data: `${SECURITY} (Ref: abc123)` });
  });

  it.each([
    ['', { 'cart[a1][qty]': '1000', update_cart: 'Update Cart' }],
    ['?add-to-cart=12&quantity=1000', undefined],
  ])(
    'the cart page gets itself back with the message on top, because it hides every error: /cart/%s',
    async (query, form) => {
      const background = { ...CUSTOMER, 'x-requested-with': 'XMLHttpRequest' };
      wordpress.answers['/cart/'] = () => new Response('<form class="woocommerce-cart-form"></form>');

      const { rule, status, text, headers } = await send('/cart/' + query, { form, headers: background });
      expect(rule).toBe('order-quantity');
      expect(status).toBe(200);
      expect(headers.get('cache-control')).toBe('no-store');
      expect(headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(text).toBe(
        '<div><ul class="woocommerce-error" role="alert"><li>The quantity is not valid. Please correct it and try again.<br>Ref: abc123</li></ul></div>' +
          '<form class="woocommerce-cart-form"></form>',
      );
      expect(wordpress.requests.map(({ method, path }) => method + ' ' + path)).toEqual(['GET /cart/']);
      const { cookie } = CUSTOMER;
      expect(fetch).toHaveBeenCalledWith(STORE + '/cart/', { headers: { cookie, 'user-agent': 'Mozilla/5.0' } });
    },
  );

  it('other background requests get the error, so that no form looks sent', async () => {
    const { status } = await send('/contact/', {
      form: { message: '<script>' },
      headers: { ...CUSTOMER, 'x-requested-with': 'XMLHttpRequest' },
    });
    expect(status).toBe(403);
  });

  it('a browser gets a page', async () => {
    const { status, text, headers } = await send('/?s=%3Cscript%3E');
    expect(status).toBe(403);
    expect(headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(text).toContain('<html lang="en">');
    expect(text).toContain(`<h1>${SECURITY}</h1>`);
    expect(text).toContain('Ref: abc123');
    expect(text).toContain('<a href="/">www.example.com</a>');
  });

  it('never contains anything the visitor sent', async () => {
    const { text } = await send('/?s=%3Cscript%3Emine', { headers: { 'cf-ray': '"><script>mine' } });
    expect(text).not.toContain('<script');
    expect(text).not.toContain('mine');
  });

  it('does not name the rule, which would help an attacker', async () => {
    const { rule, text, headers } = await send('/?s=%3Cscript%3E');
    expect(rule).toBe('script-injection');
    expect(text + JSON.stringify([...headers])).not.toContain(rule);
  });
});

describe('message', () => {
  it.each([
    [
      'personal data',
      '/?wc-ajax=checkout',
      { form: { billing_city: '<b>', _wpnonce: 'x' }, headers: CUSTOMER },
      'A name, address, phone number or note contains a link',
    ],
    [
      'quantity',
      '/cart/',
      { form: { product_id: '1', quantity: '-1' }, headers: CUSTOMER },
      'The quantity is not valid.',
    ],
    [
      'limit',
      AJAX,
      { form: { action: 'seed_comfirm_submit' }, headers: CUSTOMER, ip: newIp() },
      'Too many attempts. Please wait a minute and try again.',
    ],
  ])('says what to do: %s', async (_, path, options, words) => {
    let result = await send(path, options);
    for (let i = 0; i < 20 && result.rule === 'passed'; i++) result = await send(path, options);
    expect(result.text).toContain(words);
  });
});

describe('the log', () => {
  it('says what was stopped, without the text itself', async () => {
    const form = { note: '<script>secret</script>', action: ACTION };
    await expectStop('script-injection', AJAX, { form, headers: CUSTOMER, country: 'RU' });
    expect(log.warnings).toEqual([
      {
        message: 'blocked: script-injection www.example.com',
        guard: 'blocked',
        rule: 'script-injection',
        field: 'note',
        action: ACTION,
        host: 'www.example.com',
        path: AJAX,
        method: 'POST',
        country: 'RU',
        asn: 1,
        ray: 'abc123-BKK',
      },
    ]);
  });

  it('names the shop action, but not when it could be anything else', async () => {
    await expectStop('script-injection', '/?wc-ajax=get_x&s=%3Cscript%3E');
    await expectStop('script-injection', '/?action=%3Cscript%3E');
    expect(log.warnings.map(({ action }) => action)).toEqual(['get_x', undefined]);
  });
});

describe('the deployed Worker', () => {
  it('answers through its real entry point', async () => {
    const response = await exports.default.fetch(STORE + '/shop/');
    expect(await response.text()).toBe('store page');
  });
});
