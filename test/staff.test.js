/** Store staff may do more than customers, but only after WordPress has confirmed who they are */
import { describe, expect, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import { AJAX, CUSTOMER, STORE, expectPass, expectStop, wordpress } from './support/store.js';

const ADMIN_COOKIE = `wordpress_sec_${'a'.repeat(32)}=x; `;
const PAGE = '<iframe src="https://youtube.com/x"></iframe><script>1</script>';
const CHECKOUT = '/?wc-ajax=checkout';
const ORDER = { 'woocommerce-process-checkout-nonce': 'abc' };

/** Headers of a member of staff. The name keeps the tests apart, because a confirmed login is remembered. */
const staff = (name, adminCookie = ADMIN_COOKIE) => ({
  origin: STORE,
  referer: STORE + '/wp-admin/',
  cookie: `${adminCookie}wordpress_logged_in_${name}=STAFF`,
});

describe('staff', () => {
  it('may save HTML in wp-admin', async () => {
    await expectPass('/wp-admin/post.php', { form: { content: PAGE }, headers: staff('1') });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('may save HTML on a store page, as Avada Live does', async () => {
    await expectPass('/?fb-edit=1', { form: { shortcodes: PAGE }, headers: staff('2', '') });
    expect(wordpress.staffChecks).toEqual(['admin bar']);
  });

  it('is remembered, so WordPress is asked only once', async () => {
    for (let i = 0; i < 3; i++)
      await expectPass(AJAX, { form: { action: 'heartbeat', data: PAGE }, headers: staff('3') });
    await expectPass('/?fb-edit=1', { form: { shortcodes: PAGE }, headers: staff('3', '') });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('may upload a file above the limit for customers', async () => {
    const files = [
      ['name', 'a.zip'],
      ['async-upload', randomBytes(12 * 1048576), 'a.zip'],
    ];
    await expectPass('/wp-admin/async-upload.php', { files, headers: staff('4') });
  });

  it('may upload many files in a minute', async () => {
    const files = [['async-upload', 'x', 'i.png']];
    for (let i = 0; i < 25; i++)
      await expectPass('/wp-admin/async-upload.php', { files, headers: staff('5'), ip: '203.0.113.77' });
  });

  it('may read accounts', async () => {
    await expectPass('/wp-json/wp/v2/users/me', { headers: staff('10') });
    await expectPass('/wp-admin/edit.php?post_type=product&author=1', { headers: staff('10') });
  });

  it('may do all this with a new browser, which says where a request comes from', async () => {
    const headers = { ...staff('11'), 'sec-fetch-site': 'same-origin' };
    await expectPass('/wp-admin/post.php', { form: { content: PAGE }, headers });
  });

  it.each(['cross-site', 'same-site', 'none'])('must not follow a dangerous link from outside: %s', async (from) => {
    const headers = { ...staff('12'), 'sec-fetch-site': from };
    await expectStop('script-injection', '/wp-admin/admin.php?page=%22onfocus%3Dalert(1)', { headers });
    expect(wordpress.staffChecks).toEqual([]);
  });

  it('may use the REST API the way the editor does', async () => {
    const headers = { ...staff('6'), 'x-http-method-override': 'PUT' };
    await expectPass('/wp-json/wp/v2/pages/1', { json: { title: 'a' }, headers });
    await expectPass('/wp-json/batch/v1', { json: { requests: [{ path: '/wp/v2/widgets/1' }] }, headers });
  });

  it('may use the editors and logs of plugins', async () => {
    const form = { action: 'fusion_app_save_post_content', post_content: '[fusion_text size="1"]{user_meta,key:x}' };
    await expectPass(AJAX, { form, headers: staff('13') });
    await expectPass('/wp-admin/admin.php?page=postman_email_log&view=log&log_id=1', { headers: staff('13') });
    await expectPass('/wp-json/sliderrevolution/sliders/1', { json: { id: 1 }, headers: staff('13', '') });
  });

  it.each([
    ['order-quantity', '/cart/', { product_id: '1', quantity: '-5' }, {}],
    ['order-origin', CHECKOUT, ORDER, { origin: 'https://evil.example' }],
    ['order-nonce', CHECKOUT, { billing_first_name: 'Ann' }, {}],
    ['order-field', CHECKOUT, { ...ORDER, billing_first_name: 'WIN http://spam.example' }, {}],
  ])('must follow the rule %s like everyone else', async (rule, path, form, headers) => {
    await expectStop(rule, path, { form, headers: { ...staff('7'), ...headers } });
  });

  it('may place no more orders in a minute than everyone else', async () => {
    const order = { form: ORDER, headers: staff('9'), ip: '203.0.113.78' };
    for (let i = 0; i < 8; i++) await expectPass(CHECKOUT, order);
    await expectStop('order-rate', CHECKOUT, order);
  });
});

describe('everyone else', () => {
  it.each([
    ['made-up login in wp-admin', { cookie: ADMIN_COOKIE + 'wordpress_logged_in_x=fake' }, 'TH', ['profile']],
    ['made-up login on a store page', { cookie: 'wordpress_logged_in_x=fake' }, 'TH', ['admin bar']],
    ['login of staff, used from abroad', staff('8'), 'RU', []],
    ['no login', {}, 'TH', []],
  ])('is checked: %s', async (_, headers, country, checks) => {
    await expectStop('script-injection', AJAX, { form: { a: PAGE }, headers, country });
    expect(wordpress.staffChecks).toEqual(checks);
  });

  it('is looked up once per request, even when it is needed twice', async () => {
    const headers = { cookie: ADMIN_COOKIE + 'wordpress_logged_in_x=fake2' };
    await expectStop('script-injection', AJAX, { form: { a: 'x'.repeat(70000), b: PAGE }, headers });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('is not looked up at all for a normal form', async () => {
    const headers = { ...CUSTOMER, cookie: ADMIN_COOKIE + 'wordpress_logged_in_x=customer' };
    await expectPass(AJAX, { form: { action: 'seed_confirm' }, headers });
    expect(wordpress.staffChecks).toEqual([]);
  });
});
