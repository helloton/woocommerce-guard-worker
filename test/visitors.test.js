/** WordPress and its plugins open many doors. Only the ones that visitors need stay open for them. */
import { describe, expect, it } from 'vitest';
import {
  ACTION,
  AJAX,
  CUSTOMER,
  FEEDBACK,
  MEMBER,
  POST,
  STAFF,
  STORE,
  expectPass,
  expectStop,
  log,
  send,
} from './support/store.js';

/** A store that adds nothing to the built-in list */
const env = { SITES: { 'example.com': { mode: 'block' } } };

describe('background requests', () => {
  it.each([
    'heartbeat',
    'generate-password',
    'avada_set_ajax_post_views',
    'awb_instagram_get_data',
    'fusion_cache_map',
    'fusion_form_submit_ajax',
    'fusion_form_submit_form_to_database',
    'fusion_form_submit_form_to_database_email',
    'fusion_form_submit_form_to_email',
    'fusion_form_update_view',
    'fusion_login_nonce',
    'fusion_quick_view_load',
    'live_search_retrieve_posts',
    'get_shortcode_ajax',
    'paymentajax',
    'pys_api_event',
    'revslider_ajax_call_front',
    'sbi_load_more_clicked',
    'seed_comfirm_submit',
    'yith_wocc_load',
  ])('that pages of common plugins send: %s', async (action) => {
    await expectPass(AJAX, { form: { action, id: '5' }, headers: CUSTOMER, env });
    await expectPass(`${AJAX}?action=${action}`, { headers: CUSTOMER, env });
  });

  it.each([
    ['with a file', POST, { files: Object.entries({ action: 'seed_confirm_form_submit', note: 'paid' }) }],
    ['with JSON, which PHP does not read', `${AJAX}?action=paymentajax`, { json: { action: 'x' } }],
  ])('that visitors may send: %s', async (_, path, options) => {
    await expectPass(path, { ...options, headers: CUSTOMER, env });
  });

  it.each([
    'fusion_get_widget_markup', // runs code
    'fusion_form_submit_form_to_url', // sends a request to any address, CVE-2022-1386
    'fusion_app_save_post_content',
    'fusion_builder_save_layout',
    'fusion_reset_all_caches',
    'fusion_form_export',
    'fusionredux_p',
    'fusion-icons-uploader-action',
    'awb_studio_import_media',
    'get_fusion_post_cards',
    'get_shortcode_render',
    'ajax_dynamic_data_default_callback',
    'ajax_acf_get_field',
    'custom_option_import',
    'fusion_login_nonce_x',
    'revslider_ajax_action',
    'revslider_show_image',
    'duplicator_download',
    'woocommerce_checkout', // an order without the checks of the checkout page
    'some_plugin_save_settings',
  ])('that only staff may send: %s', async (action) => {
    await expectStop('unused-action', AJAX, { form: { action, content: 'x' }, headers: CUSTOMER, env });
    await expectStop('unused-action', `${AJAX}?action=${action}`, { headers: MEMBER, env });
    await expectPass(AJAX, { form: { action, content: 'x' }, headers: STAFF, env });
  });

  const HIDDEN = 'fusion_get_widget_markup';

  it.each([
    ['with capitals and a space', AJAX, { form: { action: ' Fusion_Get_Widget_Markup' } }],
    ['in a form with files', AJAX, { files: [['action', HIDDEN]] }],
    ['behind a harmless action in the address', `${AJAX}?action=heartbeat`, { form: { action: HIDDEN } }],
    ['in front of a harmless action in the form', `${AJAX}?action=${HIDDEN}`, { form: { action: 'heartbeat' } }],
    ['next to a harmless action', AJAX, { form: `action=${HIDDEN}&action=heartbeat` }],
    ['behind a path that ends in .css', `${AJAX}/x.css?action=${HIDDEN}`, {}],
    ['behind an encoded address', `/wp-admin/admin%2Dajax.php?action=${HIDDEN}`, {}],
    ['in another folder', `/blog${AJAX}`, { form: { action: HIDDEN } }],
    ['on the domain without www', AJAX, { form: { action: HIDDEN }, host: STORE.replace('www.', '') }],
    ['through an address of payment results', `${AJAX}?wc-api=WC_Gateway_2c2p`, { form: { action: HIDDEN } }],
  ])('that only staff may send, with the action %s', async (_, path, options) => {
    await expectStop('unused-action', path, { ...options, headers: MEMBER, env });
  });

  it.each([
    ['nowhere', POST, { form: { settings: '1' } }],
    ['as a list', AJAX, { form: { 'action[]': 'heartbeat' } }],
    ['in capitals', AJAX, { form: { ACTION: 'heartbeat' } }],
    ['only in JSON', AJAX, { json: { action: 'heartbeat' } }],
  ])('without an action, which still start every plugin: %s', async (_, path, options) => {
    await expectStop('unused-action', path, { ...options, headers: MEMBER, env });
  });

  it('are named in the log, so that a missing one is easy to add', async () => {
    await send(AJAX, { form: { action: 'new_search' }, headers: CUSTOMER, env });
    expect(log.warnings).toMatchObject([{ guard: 'blocked', rule: 'unused-action', action: 'new_search' }]);
  });
});

describe('the REST API', () => {
  it('is open for contact forms', async () => {
    await expectPass(FEEDBACK, { files: [['your-name', 'Ann']], headers: CUSTOMER, env });
    await expectPass(FEEDBACK.replace('feedback', 'refill'), { env });
  });

  it.each([
    ['list of all parts', '/wp-json/', {}],
    ['the same without a slash', '/wp-json', {}],
    ['pages', '/wp-json/wp/v2/pages', {}],
    ['names of accounts', '/wp-json/wp/v2/users?per_page=100&context=edit', {}],
    ['link previews, which name the author', '/wp-json/oembed/1.0/embed?url=https://www.example.com/', {}],
    ['many calls in one', '/wp-json/batch/v1', { json: { requests: [{ path: '/wp/v2/posts' }] } }],
    ['Slider Revolution', '/wp-json/sliderrevolution/sliders/1', { json: { id: 1 } }],
    ['another plugin', '/wp-json/some-plugin/v1/export', {}],
    ['in another folder', '/th/wp-json/wp/v2/pages', {}],
    ['written differently', '/index.php/wp-json/%77P/v2/pages', {}],
    ['behind a part that is open', '/wp-json/x/contact-form-7/v1', {}],
    ['a stock system that the store does not know', '/wp-json/wc/v3/products?consumer_key=ck_1', {}],
  ])('is only for staff: %s', async (_, path, options) => {
    await expectStop('unused-api', path, { ...options, env });
    await expectStop('unused-api', path, { ...options, headers: { ...MEMBER, authorization: 'Basic eDp5' }, env });
    await expectPass(path, { ...options, headers: STAFF, env });
  });
});

describe('a store can open more', () => {
  const open = (settings) => ({ SITES: { 'example.com': { mode: 'block', ...settings } } });

  it('background requests, which the other rules still check', async () => {
    const more = open({ visitorActions: [ACTION, 'search_*'] });
    await expectPass(AJAX, { form: { action: ACTION }, env: more });
    await expectPass(AJAX, { form: { action: 'search_products' }, env: more });
    await expectPass(AJAX, { form: { action: 'heartbeat' }, env: more });
    await expectStop('unused-action', AJAX, { form: { action: ACTION + '_2' }, env: more });
    await expectStop('script-injection', AJAX, { form: { action: ACTION, a: '<script>' }, env: more });
  });

  it('parts of the REST API', async () => {
    const more = open({ visitorApis: ['wc/store/*', 'wc/v3/*'] });
    await expectPass('/wp-json/wc/store/v1/cart', { env: more });
    await expectPass('/wp-json/wc/v3/products/1?consumer_key=ck_1', { json: { price: '1' }, env: more });
    await expectPass(FEEDBACK, { env: more });
    await expectStop('unused-api', '/wp-json/wc/v2/products', { env: more });
  });

  it('with one name instead of a list', async () => {
    const more = open({ visitorActions: ACTION, visitorApis: 'wc/v3/*' });
    await expectPass(AJAX, { form: { action: ACTION }, env: more });
    await expectPass('/wp-json/wc/v3/products', { env: more });
  });
});
