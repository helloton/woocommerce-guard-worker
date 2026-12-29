/** Known holes in WordPress, plugins and PHP that are open on every page. The ones behind a background request are in visitors.test.js. */
import { describe, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import {
  ACTION,
  AJAX,
  CUSTOMER,
  FEEDBACK,
  MEMBER,
  POST,
  STAFF,
  STAFF_ON_PAGE,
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
    ['Popup Builder, link that opens a draft', '/shop/?sg_popup_id=5', {}],
    ['WPML, command for a translation', '/en/?icl_tm_action=save_translation&resign=1&job_id=2', {}],
    ['the same in a form', '/', { form: { icl_tm_action: 'cancel_jobs', 'icl_translation_id[]': '5' } }],
    ['WordPress, changes in the Customizer that nobody may see yet', '/?wp_customize=on', {}],
    ['the same in a form', '/shop/', { form: { wp_customize: 'on', customized: '{}' } }],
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

  it('WordPress: staff can see their changes in the Customizer', async () => {
    const PREVIEW = '/shop/?customize_changeset_uuid=0b1c2d3e-1111&customize_theme=my-theme';
    await expectPass(PREVIEW + '&customize_messenger_channel=preview-0', { headers: STAFF_ON_PAGE });
    await expectPass(PREVIEW, {
      form: { wp_customize: 'on', customized: '{"blogname":"Shop"}' },
      headers: STAFF_ON_PAGE,
    });
  });

  it('WordPress: another site cannot send the login form', async () => {
    const form = { log: 'ann<b>', pwd: 'x' };
    await expectStop('plugin-exploit', '/wp-login.php', { form, headers: { origin: 'https://evil.example' } });
    await expectStop('plugin-exploit', '/wp-login.php', { form, headers: { referer: 'https://evil.example/' } });
    await expectStop('plugin-exploit', '//wp-login.php', { form, headers: { origin: 'null' } });
    await expectStop('plugin-exploit', '/wp-login.php', { form, headers: { origin: STORE + '.evil.example' } });
    await expectStop('plugin-exploit', '/wp-login.php', { form });
  });

  it('WordPress: people log in on the login page of the store', async () => {
    const form = { log: 'ann', pwd: 'x', 'wp-submit': 'Log In' };
    await expectPass('/wp-login.php', { form, headers: { origin: STORE } });
    await expectPass('/wp-login.php', { form, headers: { origin: 'null', referer: STORE + '/wp-login.php' } });
    await expectPass('/wp-login.php?action=lostpassword', { form: { user_login: 'ann' }, headers: CUSTOMER });
  });

  it('Nextend Social Login: the answer of a login somewhere else can be a form', async () => {
    const form = { code: 'x', state: 'y' };
    await expectPass('/wp-login.php?loginSocial=apple', { form, headers: { origin: 'https://appleid.apple.com' } });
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

  it('WPML: staff can manage translations', async () => {
    const PAGE = '/wp-admin/admin.php?page=wpml-translation-management%2Fmenu%2Fmain.php';
    await expectPass(PAGE + '&sm=translators&icl_tm_action=edit&user_id=5', { headers: STAFF });
    await expectPass(PAGE, { form: { icl_tm_action: 'dashboard_filter' }, headers: STAFF });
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
