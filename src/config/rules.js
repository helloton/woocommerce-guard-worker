/**
 * The rules, from top to bottom. The first one that matches decides.
 * The firewall stops everything that the address or a header alone gives away, see docs/firewall.md.
 *
 * Every condition in a match must be true. In a list of matches, one is enough.
 * Conditions, values and options are described in docs/rules.md.
 */
import { ATTACKS, isAttack } from '../checks/attack.js';

const PASSWORDS = /pass(word)?\d?(_|$)|pwd/i;
const USER_NAMES = ['email', 'log', 'login', 'user', 'user_login', 'username'];
const PERSONAL_DATA = /(^|_)(first_name|last_name|company|city|state|postcode|phone|email)$/;
const PAGE_FORMS = ['_mc4wp_form_id', '_wpcf7', 'et_pb_contactform_submit*', 'frm_action', 'gform_submit', 'wpforms'];
const RUNS_ON_SERVER =
  /\.(php\d?|phtml|phar|pht|phps|cgi|pl|py|sh|asp|aspx|jsp|exe|html?|xhtml|svg|js|htaccess|ini)(?!\w)/i;

function isBadQuantity(value, { site }) {
  return /\S/.test(value) && !(/^\s*\d{1,6}(\.\d{1,3})?\s*$/.test(value) && Number(value) <= site.maxQuantity);
}

function isUnwantedType(fileName, { site }) {
  return site.uploadTypes !== null && !site.uploadTypes.includes(fileName.split('.').pop().toLowerCase());
}

export const RULES = [
  // ---------- Requests that no customer sends ----------
  {
    name: 'too-large',
    match: { problem: 'too-large' },
    status: 413,
    message: ({ site }) => 'The file is too large. Please use a file under ' + site.maxUploadMB + ' MB.',
  },
  { name: 'too-many-fields', match: { problem: 'too-many-fields' } },
  {
    name: 'form-format',
    match: [{ problem: 'form-format' }, { field: { 'wc-ajax': /[^\w-]/ } }],
  },
  {
    name: 'plugin-exploit',
    match: [
      { field: { action: 'fusion_get_widget_markup' } }, // Avada Builder: CVE-2026-6279
      { field: { action: 'fusion_form_submit_form_to_url' } }, // Avada Builder: CVE-2022-1386
      { field: { render_logics: '*' } }, // Avada Builder
      { field: { '*': /render_logics/i } },
      { field: { '*cfdb7_file*': '*' } }, // Contact Form CFDB7: CVE-2026-107652
      {
        field: [
          [/^sgpb-(is-preview|type|target|events|conditions|css-editor|html|(should|will|did)(open|close))/i, '*'],
        ],
      }, // Popup Builder: CVE-2023-6000
      { field: { action: ['revslider_ajax_action', 'revslider_show_image'] } }, // Slider Revolution
      { field: { action: 'duplicator_download' } }, // Duplicator: CVE-2020-11738
    ],
  },
  {
    name: 'rest-route',
    match: [
      { field: { rest_route: '*' } }, // REST API through a form or an encoded query
      { path: '*/wp-json/batch/*' }, // many calls in one, only for the editor. WordPress: CVE-2026-63030
    ],
  },
  {
    name: 'user-scan', // collects the names of accounts, to guess their passwords later
    match: [
      { query: { author: /^[\d\s,-]+$/ }, not: { path: '/wp-admin/*.php' } },
      { path: '*/wp-json/wp/v2/users*', not: { path: '*/wp-json/wp/v2/users/me*' } }, // WordPress asks for a login there
    ],
  },
  {
    name: 'staff-role',
    match: [
      { field: [[/(^|[_[])roles?\]?$/i, /administrator|shop_manager|editor|manage_options/i]] },
      { field: { '*capabilities*': '*' } },
    ],
  },
  {
    name: 'payment-result-misuse', // these addresses need no browser check, so the forms of the store must not use them
    match: [
      { body: [[['add-to-cart', 'woocommerce-*-nonce'], '*']] },
      { body: { login: '*', username: '*', password: '*' } },
      { body: { register: '*', email: '*' } },
      { body: { wc_reset_password: '*', user_login: '*' } },
      { order: true },
    ].map((form) => ({ ...form, paymentResult: true })),
  },

  // ---------- Attack text ----------
  ...ATTACKS.map(({ name, isMatch }) => ({
    name,
    match: [{ field: { '*': isMatch }, except: PASSWORDS }, { file: isMatch }, { path: isMatch }],
    // A real payment must never be lost, and a gateway may send back the name of a product with HTML
    logOnlyWhen: name === 'script-injection' ? { paymentResult: true } : [],
  })),
  {
    name: 'header-attack', // some plugins save cookies and headers, or use them in the database
    appliesToStaff: true,
    match: { header: { '*': isAttack }, except: ['authorization', 'origin'] },
  },

  // ---------- Uploads ----------
  {
    name: 'upload-type',
    match: { file: [RUNS_ON_SERVER, isUnwantedType] },
    message: 'This file type is not accepted. Please attach an image or PDF.',
  },

  // ---------- Orders ----------
  {
    name: 'order-quantity',
    appliesToStaff: true,
    match: {
      field: [
        [['add-to-cart', 'product_id', 'update_cart'], '*'],
        [/^quantity(\[|$)|^cart\[[^\]]+\]\[qty\]$/, isBadQuantity],
      ],
    },
    message: 'The quantity is not valid. Please correct it and try again.',
  },
  { name: 'order-origin', appliesToStaff: true, match: { order: true, sameSite: false } },
  {
    name: 'order-session',
    match: { order: 'classic', not: { cookie: ['*wp_woocommerce_session_*', '*wordpress_logged_in_*'] } },
  },
  {
    name: 'order-nonce',
    appliesToStaff: true,
    match: { order: 'classic', not: { field: [[['woocommerce-process-checkout-nonce', '_wpnonce'], /./]] } },
  },
  {
    name: 'order-field',
    appliesToStaff: true,
    match: [
      { order: true, field: [[PERSONAL_DATA, (value) => value.length > 200 || /[<>\r\n\0]/.test(value)]] },
      { order: true, field: [[PERSONAL_DATA, /https?:\/\/|www\./i]], except: ['*company', '*email'] },
    ],
    message:
      'A name, address or phone field contains a link or an unsupported character. Please correct it and try again.',
  },

  // ---------- Too many in one minute from one IP ----------
  { name: 'order-rate', appliesToStaff: true, limitPerMinute: 8, match: { order: true } },
  {
    name: 'account-rate', // guessed passwords, many new accounts, unwanted mails about a lost password
    limitPerMinute: 10,
    match: [
      {
        body: [
          [USER_NAMES, '*'],
          [PASSWORDS, '*'],
        ],
      },
      { body: [[['register', 'user_login'], '*']] },
    ],
  },
  {
    name: 'form-rate',
    limitPerMinute: 20,
    match: [
      { file: /./ },
      { body: { coupon_code: /./ } },
      { field: { orderid: '*', order_email: '*' } }, // order tracking
      { method: 'POST', path: ['*/wp-json/contact-form-7/*', '*/admin-post.php', '*/wp-comments-post.php'] },
      { body: [[PAGE_FORMS, '*']] },
      {
        body: {
          action: [
            'elementor_pro_forms_send*',
            'et_pb_submit*',
            'fluentform_submit*',
            'forminator_submit*',
            'frm_entries_create*',
            'fusion_form_submit*',
            'nf_ajax_submit*',
            'seed_comfirm*',
            'seed_confirm*',
            'sgpb_subscription*',
            'wpcf7*',
            'wpforms_submit*',
          ],
        },
      },
    ],
  },
];
