/** Known holes in plugins that open on every page of a store. The ones behind a background request are in visitors.test.js. */
import { describe, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import {
  ACTION,
  AJAX,
  API,
  CUSTOMER,
  FEEDBACK,
  MEMBER,
  POST,
  STAFF,
  STORE,
  expectPass,
  expectStop,
} from './support/store.js';

const RESULT = '/?wc-api=WC_Gateway_2c2p';
const LOGIN = 'Basic ' + btoa('a:b');
const SCRIPT = { 'sgpb-is-preview': '0', 'sgpb-WillOpen': 'alert(1)' };
const INSTAGRAM = 'awb_instagram_get_data';
const HEARTBEAT = 'data[wpo-heartbeat-1][updraft_smush_ajax][subaction]';
const CONTACT = ['_wpcf7', '5'];
const RUN_ACTION = btoa('{"link_target":{"data":"action_hook","action_name":"wp_scheduled_delete"}}');

describe('a known hole', () => {
  it.each([
    ['Avada Builder, render logic', AJAX, { form: { action: ACTION, render_logics: 'W10=' } }],
    ['Avada Builder, dynamic value', AJAX, { form: { action: INSTAGRAM, 'args[dynamic_params]': RUN_ACTION } }],
    ['the same with more brackets', AJAX, { form: { action: INSTAGRAM, 'args[a][dynamic_params][]': RUN_ACTION } }],
    ['the same without encoding', AJAX, { form: { action: INSTAGRAM, 'args[dynamic_params]': atob(RUN_ACTION) } }],
    ['the same in an address', `${AJAX}?action=${INSTAGRAM}&args%5Bdynamic%5Fparams%5D=${RUN_ACTION}`, {}],
    ['Popup Builder, script', '/', { form: SCRIPT }],
    ['the same in a form with a file', '/', { files: [['f', randomBytes(3e6), 'a.jpg'], ...Object.entries(SCRIPT)] }],
    ['the same in the address', '/?' + new URLSearchParams(SCRIPT), {}],
    ['the same behind a path that ends in .css', '/x.css?' + new URLSearchParams(SCRIPT), {}],
    ['the same through the address of payment results', RESULT, { form: SCRIPT }],
    ['the same on the domain without www', '/', { form: SCRIPT, host: STORE.replace('www.', '') }],
    ['CFDB7, deletion of a file', FEEDBACK, { files: Object.entries({ 'your-name': 'x', attackcfdb7_file: 'x' }) }],
    ['CFDB7, name that ends a text of the database', FEEDBACK, { files: [CONTACT, ["x',form_value=1#", 'a']] }],
    ['the same in the key of a list', FEEDBACK, { files: [CONTACT, ["your-name[x']", 'a']] }],
    ['the same in an entry of a list', FEEDBACK, { files: [CONTACT, ['your-name[]', "x'"], ['your-name[]', ',1#']] }],
    ['the same with a word behind it', '/', { form: { _wpcf7: '5', 'your-name[]': "x'or 1" } }],
    ['All-In-One Security, unsigned command', '/', { form: { udrpc_message: 'x', format: '1', key_name: 'x' } }],
    ['Popup Builder, popup that is not public', '/?sg_popup_preview_id=5', {}],
    ['W3 Total Cache, file of the server', '/?f_array%5B%5D=wp-content/debug.txt', {}],
    ['WP-Optimize, command in a sign of life', AJAX, { form: { action: 'heartbeat', [HEARTBEAT]: 'clean_all' } }],
    ['the same with the action in the address', `${AJAX}?action=heartbeat`, { form: { [HEARTBEAT]: 'clean_all' } }],
    ['PHP, progress of an upload', '/', { files: Object.entries({ PHP_SESSION_UPLOAD_PROGRESS: 'x', a: '1' }) }],
    ['WPML, login on the domain of another language', '/?wpml_sso_token_domain=x&wpml_user_signed_in=1', {}],
    ['the same on the login page', '/wp-login.php?wpml_sso_token_domain=x', {}],
    ['WPCode, all snippets off', '/shop/?wpcode-safe-mode=1&x=wp-login.php', {}],
  ])('%s', async (_, path, options) => {
    await expectStop('plugin-exploit', path, { ...options, headers: CUSTOMER });
  });

  it('WordPress: customers can ask whether their login has ended', async () => {
    const form = { action: 'heartbeat', 'data[wp-auth-check]': 'true', interval: '60', _nonce: 'x' };
    await expectPass(AJAX, { form, headers: MEMBER });
  });

  it('CFDB7: customers can write as they like, and choose from a list', async () => {
    const files = [
      CONTACT,
      ['your-message', "It's 'nice'"],
      ['kind[]', "Men's"],
      ['kind[]', 'Bags 12"'],
      ["it's", '1'],
    ];
    await expectPass(FEEDBACK, { files: files.slice(0, 4), headers: CUSTOMER });
    await expectPass('/', { files: files.slice(1), headers: CUSTOMER });
  });

  it('Nextend Social Login: another site cannot take a social login away from an account', async () => {
    const UNLINK = '/wp-login.php?loginSocial=google&action=unlink';
    await expectStop('plugin-exploit', UNLINK, { headers: { referer: 'https://evil.example/' } });
    await expectStop('plugin-exploit', UNLINK);
    await expectPass(UNLINK, { headers: MEMBER });
  });

  it('WPCode: staff can open the login page after a mistake in a snippet', async () => {
    await expectPass('/wp-login.php?wpcode-safe-mode=1');
    await expectPass('/wp-admin/?wpcode-safe-mode=1', { headers: STAFF });
  });

  it('Avada Builder: visitors can load more pictures from Instagram', async () => {
    const form = { action: INSTAGRAM, page: '2', 'args[limit]': '8', 'args[dynamic_params]': '' };
    await expectPass(AJAX, { form, headers: CUSTOMER });
  });

  it.each([
    ['in a form', AJAX, { form: { action: ACTION } }],
    ['in an address', `${POST}?action=${ACTION}`, {}],
  ])('All-in-One WP Migration, login header that it would save: %s', async (_, path, options) => {
    await expectStop('plugin-exploit', path, { ...options, headers: { ...CUSTOMER, authorization: LOGIN } });
    await expectStop('plugin-exploit', path, {
      ...options,
      headers: { ...CUSTOMER, authorization: LOGIN.toLowerCase() },
    });
    await expectPass('/shop/', { headers: { authorization: LOGIN } });
  });
});

describe('mails that the store has sent', () => {
  const MAIL = 'page=postman_email_log&view=log&log_id=1';

  it.each([
    ['on the home page', '/?' + MAIL],
    ['in wp-admin', '/wp-admin/admin.php?' + MAIL],
    ['through a background request', `${AJAX}?action=${ACTION}&${MAIL}`],
    ['with encoded letters', '/?%70age=%2570ostman_email_log&view=log&log%5Fid=1'],
    ['with a space before the name', '/?+page=postman_email_log&view=log&log_id=1'],
    ['behind another page', '/shop/?page=2&' + MAIL],
  ])('are private: %s', async (_, path) => {
    await expectStop('plugin-exploit', path);
    await expectStop('plugin-exploit', path, { headers: MEMBER });
  });

  it('have a list that staff can open from a bookmark', async () => {
    await expectPass('/wp-admin/admin.php?page=postman_email_log', { headers: { ...STAFF, 'sec-fetch-site': 'none' } });
  });
});

describe('text that a plugin would run', () => {
  it.each([
    '[acf field="user_email" post_id="user_1"]',
    '[acf field=user_email post_id=user_1]',
    "x [wpcode id='5']",
    '[contact-form-7 id="5" title="x"]',
    '[user_list role=administrator]',
    '[embed width="1"]http://192.0.2.1/[/embed]',
    '&#91;fusion_text a="1"&#93;',
    '[fusion_toc render_logics="W3s="]',
    '{"a":{"render_logics":"W3s="}}',
    '{action_hook,action_name:wp_scheduled_delete}',
    '{ action , wp_scheduled_delete }',
    'Ann {user_meta,user_id:1,field:billing_email}',
    '{shortcode,x}',
    '{post_custom_field,x}',
    '{acf_text,field:x}',
    '{woo_order_billing_phone,order_id:5}',
    '&#123;action_hook,x&#125;',
  ])('%s', async (text) => {
    const headers = CUSTOMER;
    await expectStop('shortcode-injection', '/?type=x&recaptcha_error=' + encodeURIComponent(text));
    await expectStop('shortcode-injection', AJAX, { form: { action: ACTION, 'args[link_target]': text }, headers });
    // Avada sends its form inside of one field
    const formData = new URLSearchParams({ name: text, message: 'hello' }).toString();
    await expectStop('shortcode-injection', AJAX, { form: { action: 'fusion_form_submit_ajax', formData }, headers });
  });
});

describe('ways around WordPress permissions', () => {
  const headers = CUSTOMER;
  const API_IN_FORM = { form: { rest_route: '/wp/v2/users' }, headers };

  it.each([
    ['REST API through a form', 'rest-route', '/shop/', API_IN_FORM],
    ['REST API with a dot', 'rest-route', '/', { form: 'rest.route=/wp/v2/users', headers }],
    ['REST API with an open bracket', 'rest-route', '/', { form: 'rest%5Broute=/wp/v2/users', headers }],
    ['REST API with a hidden end of the name', 'rest-route', '/', { form: 'rest_route%00x=/wp/v2/users', headers }],
    ['REST API with an encoded letter', 'rest-route', '/?%72est_route=/wp/v2/users', {}],
    ['REST API behind the name of a static file', 'rest-route', '/x.css?%72est_route=/wp/v2/users', {}],
    ['REST API in JSON', 'rest-route', '/', { json: { a: null, rest_route: '/wp/v2/users' }, headers }],
    ['REST API with a made-up login header', 'rest-route', API, { ...API_IN_FORM, headers: { authorization: 'x' } }],
    ['sign-up as administrator', 'staff-role', '/my-account/', { form: { wp_user_role: 'administrator' }, headers }],
    [
      'sign-up with a role in a list',
      'staff-role',
      '/my-account/',
      { form: { 'user[role]': 'shop_manager' }, headers },
    ],
    ['sign-up with capabilities', 'staff-role', '/', { form: { 'wp_capabilities[administrator]': '1' }, headers }],
    ['names of accounts by number', 'user-scan', '/?author=1', {}],
    ['names of accounts by number, with an encoded letter', 'user-scan', '/?%61uthor=1', {}],
    ['names of accounts by number, as a list', 'user-scan', '/shop/?author[]=2', {}],
    ['names of accounts by number, behind the address of wp-admin', 'user-scan', '/wp-admin/x/?author=1', {}],
    ['page of wp-admin on a page of the store', 'admin-page', '/?page=some-plugin-export', {}],
    ['page of wp-admin behind a page number', 'admin-page', '/shop/?page=2&page=some-plugin', {}],
    ['page of wp-admin in the background', 'admin-page', AJAX, { form: { action: ACTION, page: 'a' }, headers }],
    ['settings of WordPress', 'admin-page', '/', { form: { option_page: 'general' }, headers }],
  ])('%s', async (_, rule, path, options) => {
    await expectStop(rule, path, options);
  });
});
