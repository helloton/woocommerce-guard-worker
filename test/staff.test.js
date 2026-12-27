/** Store staff may do more than customers, but only after WordPress has confirmed who they are */
import { describe, expect, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import {
  ACTION,
  ADMIN_COOKIE,
  AJAX,
  CUSTOMER,
  MEMBER,
  STAFF,
  STAFF_ON_PAGE,
  STORE,
  expectPass,
  expectStop,
  newIp,
  send,
  wordpress,
} from './support/store.js';

const PAGE = '<iframe src="https://youtube.com/x"></iframe><script>1</script>';
const CHECKOUT = '/?wc-ajax=checkout';
const ORDER = { 'woocommerce-process-checkout-nonce': 'abc' };
const ATTACK = { action: ACTION, a: PAGE };
const FAKE = { cookie: ADMIN_COOKIE + 'wordpress_logged_in_x=fake' };

describe('staff', () => {
  it('may save HTML in wp-admin', async () => {
    await expectPass('/wp-admin/post.php', { form: { content: PAGE }, headers: STAFF });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('may save HTML on a store page, as Avada Live does', async () => {
    await expectPass('/?fb-edit=1', { form: { shortcodes: PAGE }, headers: STAFF_ON_PAGE });
    expect(wordpress.staffChecks).toEqual(['admin bar']);
  });

  it('is remembered, so WordPress is asked only once', async () => {
    for (let i = 0; i < 3; i++) await expectPass(AJAX, { form: { action: 'heartbeat', data: PAGE }, headers: STAFF });
    await expectPass('/?fb-edit=1', { form: { shortcodes: PAGE }, headers: STAFF_ON_PAGE });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('is known from an open page of wp-admin, so WordPress is not asked at all', async () => {
    await expectPass('/wp-admin/', { headers: { ...STAFF, 'sec-fetch-site': 'none' } });
    const request = { form: { data: PAGE }, headers: STAFF, ip: newIp() };
    for (let i = 0; i < 40; i++) await expectPass(AJAX, request);
    expect(wordpress.staffChecks).toEqual([]);
  });

  it('may upload a file above the limit for customers', async () => {
    const files = [
      ['name', 'a.zip'],
      ['async-upload', randomBytes(12 * 1048576), 'a.zip'],
    ];
    await expectPass('/wp-admin/async-upload.php', { files, headers: STAFF });
  });

  it('may upload many files in a minute', async () => {
    const upload = { files: [['async-upload', 'x', 'i.png']], headers: STAFF, ip: newIp() };
    for (let i = 0; i < 25; i++) await expectPass('/wp-admin/async-upload.php', upload);
  });

  it('may read accounts', async () => {
    await expectPass('/wp-json/wp/v2/users/me', { headers: STAFF });
    await expectPass('/wp-admin/edit.php?post_type=product&author=1', { headers: STAFF });
  });

  it('may do all this with a new browser, which says where a request comes from', async () => {
    const headers = { ...STAFF, 'sec-fetch-site': 'same-origin' };
    await expectPass('/wp-admin/post.php', { form: { content: PAGE }, headers });
  });

  it.each(['cross-site', 'same-site', 'none'])('must not follow a dangerous link from outside: %s', async (from) => {
    const headers = { ...STAFF, 'sec-fetch-site': from };
    await expectStop('script-injection', '/wp-admin/admin.php?page=%22onfocus%3Dalert(1)', { headers });
  });

  it.each(['cross-site', 'none'])('may open a page of wp-admin from a mail or a bookmark: %s', async (from) => {
    await expectPass('/wp-admin/post.php?post=1&action=edit', { headers: { ...STAFF, 'sec-fetch-site': from } });
  });

  it('may use the REST API the way the editor does', async () => {
    const headers = { ...STAFF, 'x-http-method-override': 'PUT' };
    await expectPass('/wp-json/wp/v2/pages/1', { json: { title: 'a' }, headers });
    await expectPass('/wp-json/batch/v1', { json: { requests: [{ path: '/wp/v2/widgets/1' }] }, headers });
  });

  it('may use the editors and logs of plugins', async () => {
    const form = { action: 'fusion_app_save_post_content', post_content: '[fusion_text size="1"]{user_meta,key:x}' };
    await expectPass(AJAX, { form, headers: STAFF });
    await expectPass('/wp-admin/admin.php?page=postman_email_log&view=log&log_id=1', { headers: STAFF });
    await expectPass('/wp-json/sliderrevolution/sliders/1', { json: { id: 1 }, headers: STAFF_ON_PAGE });
  });

  it.each([
    ['order-quantity', '/cart/', { product_id: '1', quantity: '-5' }, {}],
    ['order-origin', CHECKOUT, ORDER, { origin: 'https://evil.example' }],
    ['order-nonce', CHECKOUT, { billing_first_name: 'Ann' }, {}],
    ['order-field', CHECKOUT, { ...ORDER, billing_first_name: 'WIN http://spam.example' }, {}],
  ])('must follow the rule %s like everyone else', async (rule, path, form, headers) => {
    await expectStop(rule, path, { form, headers: { ...STAFF, ...headers } });
  });

  it('may place no more orders in a minute than everyone else', async () => {
    const order = { form: ORDER, headers: STAFF, ip: newIp() };
    for (let i = 0; i < 8; i++) await expectPass(CHECKOUT, order);
    await expectStop('order-rate', CHECKOUT, order);
  });
});

describe('everyone else', () => {
  it.each([
    ['made-up login in wp-admin', FAKE, 'TH', ['profile']],
    ['made-up login on a store page', { cookie: 'wordpress_logged_in_x=fake' }, 'TH', ['admin bar']],
    ['login of staff, used from abroad', STAFF, 'RU', []],
    ['no login', {}, 'TH', []],
  ])('is checked: %s', async (_, headers, country, checks) => {
    await expectStop('script-injection', AJAX, { form: ATTACK, headers, country });
    expect(wordpress.staffChecks).toEqual(checks);
  });

  it.each([
    ['is sent away from wp-admin', '/wp-admin/', 302],
    ['opens a file that is open to all', '/wp-admin/load-styles.php', 200],
  ])('is still unknown when a visitor %s', async (_, path, status) => {
    wordpress.answers[path] = () => new Response(null, { status });
    expect((await send(path, { headers: FAKE })).status).toBe(status);
    await expectStop('script-injection', AJAX, { form: ATTACK, headers: FAKE });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('is still unknown after an open page without a login', async () => {
    await expectPass('/wp-admin/');
    await expectStop('script-injection', AJAX, { form: ATTACK });
  });

  it('cannot keep WordPress busy with made-up logins', async () => {
    const ip = newIp();
    const attack = (i) => ({ form: ATTACK, headers: { cookie: `wordpress_logged_in_x=fake${i}` }, ip });
    for (let i = 0; i < 35; i++) await expectStop('script-injection', AJAX, attack(i));
    expect(wordpress.staffChecks).toHaveLength(30);
  });

  it('is looked up once per request, even when it is needed twice', async () => {
    await expectStop('script-injection', AJAX, { form: { ...ATTACK, b: 'x'.repeat(70000) }, headers: FAKE });
    expect(wordpress.staffChecks).toEqual(['profile']);
  });

  it('is not looked up at all for a normal form', async () => {
    const headers = { ...CUSTOMER, cookie: ADMIN_COOKIE + 'wordpress_logged_in_x=customer' };
    await expectPass(AJAX, { form: { action: 'seed_comfirm_submit' }, headers });
    expect(wordpress.staffChecks).toEqual([]);
  });
});

describe('wp-admin without a login of staff', () => {
  const ORDER_PAGE = '/wp-admin/post.php?post=1&action=edit';

  it.each([
    ['a page with a command', '/wp-admin/admin.php?page=w3tc_extensions&action=deactivate&extension=a', {}],
    ['the start page with a command', '/wp-admin/?page=a', {}],
    ['a page of a network', '/wp-admin/network/?page=a', {}],
    ['a form', '/wp-admin/options.php', { form: { a: '1' } }],
    ['a file', '/wp-admin/async-upload.php', { files: [['async-upload', 'x', 'i.png']] }],
    ['a request without content', '/wp-admin/options.php', { method: 'PUT' }],
    ['an encoded address', '/wp-admin/admin%2Ephp?page=a', {}],
    ['two slashes', '//wp-admin//options.php', { form: { a: '1' } }],
    ['an address that goes on behind the file', '/wp-admin/admin.php/x.css?page=a', {}],
  ])('leads to the login page, before a plugin can run: %s', async (_, path, options) => {
    const { status, headers } = await expectStop('login-first', path, options);
    expect(status).toBe(302);
    expect(headers.get('location')).toBe(`${STORE}/wp-login.php?redirect_to=${encodeURIComponent(STORE + path)}`);
    expect(wordpress.staffChecks).toEqual([]);
  });

  it.each([
    ['a made-up login', FAKE, 'TH'],
    ['the login of a customer', MEMBER, 'TH'],
    ['the login of staff, used from abroad', STAFF, 'RU'],
  ])('leads to the start page of wp-admin, where WordPress decides: %s', async (_, headers, country) => {
    const result = await expectStop('login-first', ORDER_PAGE, { headers, country });
    expect(result.status).toBe(302);
    expect(result.headers.get('location')).toBe(STORE + '/wp-admin/');
  });

  it.each([
    ['start page', '/wp-admin/'],
    ['page without a command', '/wp-admin/edit.php'],
    ['styles of the login page', '/wp-admin/load-styles.php?c=0&load%5B%5D=login'],
    ['scripts of the login page', '/wp-admin/load-scripts.php?c=0&load%5B%5D=jquery-core'],
    ['style', '/wp-admin/css/login.min.css?ver=1'],
    ['picture', '/wp-admin/images/w-logo-blue.png?ver=1'],
    ['update of the database', '/wp-admin/upgrade.php?step=1'],
    ['background request', AJAX + '?action=heartbeat'],
  ])('is open as far as WordPress needs it: %s', async (_, path) => {
    await expectPass(path);
  });
});
