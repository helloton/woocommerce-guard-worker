/** A site without WooCommerce, for example of a company. Visitors have no account, and there is only one contact form. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_COOKIE,
  AJAX,
  CUSTOMER,
  FEEDBACK,
  MEMBER,
  SITES,
  STAFF,
  STAFF_ON_PAGE,
  STORE,
  expectPass,
  expectStop,
  log,
  wordpress,
} from './support/store.js';

const SITE = { mode: 'block', shop: false, staffCountries: ['TH', 'XX'], visitorForms: ['_wpcf7'], uploadTypes: [] };
const env = { SITES: { 'example.com': SITE } };
const TEXT = { action: 'heartbeat', text: '<iframe src="https://youtube.com/x"></iframe>' }; // only staff may send this
const CONTACT = { _wpcf7: '5', _wpcf7_unit_tag: 'wpcf7-f5-p7-o1', 'your-name': 'Ann', 'your-email': 'ann@example.com' };

beforeEach(() => {
  wordpress.hasShop = false;
});

describe('staff', () => {
  it('are the people who can open the list of posts', async () => {
    await expectPass(AJAX, { form: TEXT, headers: STAFF, env });
    expect(wordpress.staffChecks).toEqual(['edit']);
  });

  it('see the menu for new posts on every page', async () => {
    await expectPass('/?vc_editable=true', { form: TEXT, headers: STAFF_ON_PAGE, env });
    expect(wordpress.staffChecks).toEqual(['admin bar']);
  });

  it.each([
    ['in wp-admin', AJAX, { cookie: ADMIN_COOKIE + MEMBER.cookie }, 'edit'],
    ['on a page', AJAX, MEMBER, 'admin bar'],
  ])('are not all members, who have a profile and a black bar too: %s', async (_, path, headers, question) => {
    await expectStop('script-injection', path, { form: TEXT, headers, env });
    expect(wordpress.staffChecks).toEqual([question]);
  });

  it.each(['', 'index.php', 'profile.php', 'admin.php'])(
    'are not known from a page that every member can open: /wp-admin/%s',
    async (page) => {
      const headers = { cookie: ADMIN_COOKIE + MEMBER.cookie };
      await expectPass('/wp-admin/' + page, { headers, env });
      await expectStop('script-injection', AJAX, { form: TEXT, headers, env });
      expect(wordpress.staffChecks).toEqual(['edit']);
    },
  );

  it.each(['edit', 'post', 'post-new', 'upload', 'users', 'plugins', 'themes', 'nav-menus', 'widgets'])(
    'are known from a page that only they can open: /wp-admin/%s.php',
    async (page) => {
      await expectPass(`/wp-admin/${page}.php`, { headers: STAFF, env });
      await expectPass(AJAX, { form: TEXT, headers: STAFF, env });
      expect(wordpress.staffChecks).toEqual([]);
    },
  );

  it('can work in each country that the site names', async () => {
    const save = { form: { content: TEXT.text }, headers: STAFF, env };
    await expectPass('/wp-admin/post.php', { ...save, country: 'XX' });
    await expectPass('/wp-admin/post.php', { ...save, country: 'TH' });
    await expectStop('login-first', '/wp-admin/post.php', { ...save, country: 'JP' });
  });
});

describe('a form that the site has', () => {
  it.each([
    ['contact form in the background', FEEDBACK, { files: Object.entries(CONTACT) }],
    ['contact form without JavaScript', '/contact/', { form: CONTACT }],
    ['the same in the layout for files', '/contact/', { files: Object.entries(CONTACT) }],
    ['login', '/wp-login.php', { form: { log: 'ann', pwd: 'x' } }],
    ['password of a page', '/wp-login.php?action=postpass', { form: { post_password: 'x' } }],
    ['background request', AJAX, { form: { action: 'heartbeat' } }],
  ])('goes on: %s', async (_, path, options) => {
    await expectPass(path, { ...options, headers: CUSTOMER, env });
  });

  it('is still checked by the other rules', async () => {
    const headers = CUSTOMER;
    await expectStop('script-injection', '/contact/', { form: { ...CONTACT, 'your-name': '<script>' }, headers, env });
    await expectStop('upload-type', FEEDBACK, { files: [...Object.entries(CONTACT), ['f', 'x', 'a.jpg']], env });
  });

  it('can be named with a pattern, and one name needs no list', async () => {
    const named = (visitorForms) => ({ SITES: { 'example.com': { ...SITE, visitorForms } } });
    await expectPass('/', { form: { 'wpforms[id]': '7' }, env: named(['_wpcf7', 'wpf*']) });
    await expectPass('/', { form: { 'wpforms[id]': '7' }, env: named('wpforms') });
    await expectStop('unused-form', '/', { form: CONTACT, env: named('wpforms') });
    await expectStop('unused-form', '/', { form: CONTACT, env: named([]) });
  });

  it('can be any form when the site names none', async () => {
    await expectPass('/', { form: { my_plugin_save: '1' }, headers: CUSTOMER, env: { SITES } });
  });
});

describe('a form that the site does not have', () => {
  it.each([
    ['command for a plugin', '/', { form: { my_plugin_save: '1' } }],
    ['the same on the start file', '/index.php', { form: { my_plugin_save: '1' } }],
    ['name of the contact form only in the address', '/?_wpcf7=5', { form: { a: '1' } }],
    ['name that only looks similar', '/', { form: { x_wpcf7: '5' } }],
    ['form with a file', '/contact/', { files: [['f', 'x', 'a.jpg']] }],
    ['form without content', '/contact/?lang=en', { method: 'POST' }],
    ['other method', '/', { method: 'PUT', form: { a: '1' } }],
    ['JSON', '/', { json: { a: 1 } }],
    ['XML-RPC', '/xmlrpc.php', { raw: '<methodCall></methodCall>', type: 'text/xml' }],
    ['comment', '/wp-comments-post.php', { form: { comment: 'Nice', comment_post_ID: '1' } }],
    ['trackback', '/news/trackback/', { form: { title: 'x', url: 'https://spam.example/' } }],
    ['login in another folder', '/a/wp-login.php', { form: { log: 'ann', pwd: 'x' } }],
    ['wp-admin in another folder', '/a/wp-admin/options.php', { form: { a: '1' } }],
  ])('leads back to the page and never reaches WordPress: %s', async (_, path, options) => {
    const { status, headers } = await expectStop('unused-form', path, { ...options, headers: CUSTOMER, env });
    expect(status).toBe(303); // the browser opens the page again, without the form
    expect(headers.get('location')).toBe(STORE + path);
  });

  it('is named in the log by a field, but never with its content', async () => {
    await expectStop('unused-form', '/', { form: { 'my form[name]': 'Ann', b: '1' }, env });
    await expectStop('unused-form', '/', { form: '{"email":"ann@example.com"}', env });
    expect(log.warnings.map(({ field }) => field)).toEqual(['my_form', 'email']);
    expect(JSON.stringify(log.warnings)).not.toMatch(/Ann|ann@/);
  });

  it('may be sent by staff', async () => {
    await expectPass('/?vc_editable=true', { form: { my_editor: '1' }, headers: STAFF_ON_PAGE, env });
  });

  it('leads to the login page in wp-admin, where the login of staff has ended', async () => {
    await expectStop('login-first', '/wp-admin/options.php', { form: { a: '1' }, env });
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])('does not mean page views: %s', async (method) => {
    await expectPass('/?a=1', { method, env });
    expect(log.warnings).toEqual([]);
  });

  it('does not mean a question with the method QUERY, which only reads, like a page view', async () => {
    const question = { method: 'QUERY', raw: 'Which wallet (with RFID) is thin?', type: 'text/plain', env };
    await expectPass('/.well-known/search', question);
    await expectPass('/.well-known/search', {
      method: 'QUERY',
      json: { q: '\u0e01\u0e23\u0e30\u0e40\u0e1b\u0e4b\u0e32' },
      env,
    });
    await expectStop('sql-injection', '/.well-known/search', { ...question, raw: "1' union select 1" });
  });
});
