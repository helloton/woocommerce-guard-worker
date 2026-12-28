/**
 * The rules, from top to bottom. The first one that matches decides.
 * The firewall stops everything that the address or a header alone gives away, see docs/firewall.md.
 *
 * Every condition in a match must be true. In a list of matches, one is enough.
 * Conditions, values and options are described in docs/rules.md.
 */
import { hasCommand, withoutCommand } from '../checks/admin-link.js';
import { ATTACKS, HARMLESS_HEADERS, isAttack } from '../checks/attack.js';
import { isResultOfOrder } from '../checks/payment.js';
import { findLoginPage, hasStaffLogin } from '../checks/staff.js';
import { isUnusedAction, isUnusedApi, isUnusedForm } from '../checks/unused.js';
import { LOGIN_PAGE, RESULT_2C2P, STAFF_FILES } from './traffic.js';
import { FORM_ACTIONS } from './visitors.js';

const BACKGROUND = ['*/admin-ajax.php*', '*/admin-post.php*'];
const REST_API = ['*/wp-json', '*/wp-json/*'];
const PASSWORDS = /pass(word)?\d?(_|$)|pwd/i;
const USER_NAMES = ['email', 'log', 'login', 'user', 'user_login', 'username'];
const PERSONAL_DATA = /(^|_)(first_name|last_name|company|city|state|postcode|phone|email)$/;
const PAGE_FORMS = ['_mc4wp_form_id', '_wpcf7', 'et_pb_contactform_submit*', 'frm_action', 'gform_submit', 'wpforms'];
const POPUP_SETTINGS =
  /^(sg_popup_preview_id$|sgpb-(is-preview|type|target|events|conditions|css-editor|html|(should|will|did)(open|close)))/i;
const ENDS_TEXT = /'(?!(s|t|d|m|re|ll|ve)\b)/i; // an apostrophe that is not in the middle of a word, such as men's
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
    match: [{ problem: 'form-format' }, { deepNames: true }, { field: { 'wc-ajax': /[^\w-]/ } }],
  },
  {
    name: 'plugin-exploit', // holes that are open on every page. The others are behind unused-action and unused-api.
    match: [
      { field: { render_logics: '*' } }, // Avada Builder
      { field: { '*dynamic_params*': /./ } }, // Avada Builder runs any action of WordPress that is named in it
      { field: { '*cfdb7_file*': '*' } }, // Contact Form CFDB7: CVE-2026-107652
      // It also puts names and lists of a form into a command for the database: CVE-2025-4665
      { body: { _wpcf7: '*' }, field: [[/['"\\]/, '*']] },
      { body: { _wpcf7: '*' }, field: [[/\[/, ENDS_TEXT]] },
      { field: [[POPUP_SETTINGS, '*']] }, // Popup Builder: CVE-2023-6000
      { field: { page: 'postman_*', log_id: '*' } }, // Post SMTP shows the mails of the store: CVE-2025-11833
      { field: { f_array: '*' } }, // W3 Total Cache shows files of the server: CVE-2026-9282
      // WP-Optimize takes commands from a sign of life. A page only asks whether the login has ended: CVE-2026-2712
      { field: { action: 'heartbeat' }, body: [[/^data\[(?!wp-auth-check\])/i, '*']] },
      { path: BACKGROUND, header: { authorization: 'basic *' } }, // All-in-One WP Migration: CVE-2026-89064
      { body: { udrpc_message: '*', format: { below: 2 } } }, // All-In-One Security: CVE-2026-96825
      { query: { loginSocial: '*', action: 'unlink' }, sameSite: false }, // Nextend Social Login: CVE-2025-13737
      { field: { wpml_sso_token_domain: '*' } }, // WPML, for shops with one domain per language: CVE-2026-76877
      // WPCode switches all snippets off. Staff do this on their own pages: CVE-2026-101301
      { field: { 'wpcode-safe-mode': '*' }, not: { path: [STAFF_FILES, LOGIN_PAGE] } },
      { body: { php_session_upload_progress: '*' } }, // PHP itself: CVE-2026-109619, CVE-2026-115560
    ],
  },
  { name: 'rest-route', match: { field: { rest_route: '*' } } }, // the REST API through a form or an encoded address
  {
    name: 'user-scan', // collects the names of accounts, to guess their passwords later
    match: { query: { author: /^[\d\s,-]+$/ }, not: { path: '/wp-admin/*.php' } },
  },
  { name: 'unused-action', match: { path: BACKGROUND, test: isUnusedAction } },
  { name: 'unused-api', match: { path: REST_API, test: isUnusedApi } },
  {
    name: 'admin-page', // some plugins look only at the name of their page in wp-admin, not at who asks for it
    match: [
      { query: { page: /[a-z]/i }, not: { path: '/wp-admin/*' } },
      { field: { page: /[a-z]/i }, path: BACKGROUND },
      { field: { option_page: '*' } },
    ],
  },
  {
    name: 'admin-link',
    appliesToStaff: true, // it is their login that such a link uses
    match: {
      method: ['GET', 'HEAD'],
      path: [STAFF_FILES, LOGIN_PAGE],
      header: { 'sec-fetch-site': ['cross-site', 'same-site', 'none'] },
      test: hasCommand,
    },
    redirect: withoutCommand,
  },
  {
    name: 'login-first', // some plugins obey the address of these files before WordPress asks for a login: CVE-2024-12006
    appliesToStaff: true, // the last check also knows staff who come from a mail or a bookmark
    match: { path: STAFF_FILES, any: [{ query: { '*': '*' } }, { not: { method: ['GET', 'HEAD'] } }] },
    unless: hasStaffLogin,
    redirect: findLoginPage,
  },
  {
    name: 'unused-form', // also comments and trackbacks, which WordPress takes on every site
    match: {
      test: isUnusedForm,
      not: [{ method: ['GET', 'HEAD', 'OPTIONS'] }, { path: [...BACKGROUND, ...REST_API, '/wp-login.php'] }],
    },
    // The visitor sees the page again, not an error, because a page can also arrive as a form after a challenge of Cloudflare
    redirect: ({ url }) => url.href,
    status: 303,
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
    match: {
      paymentResult: true,
      any: [
        { order: true },
        { body: [[['add-to-cart', 'woocommerce-*-nonce'], '*']] },
        { body: { login: '*', username: '*', password: '*' } },
        { body: { register: '*', email: '*' } },
        { body: { wc_reset_password: '*', user_login: '*' } },
      ],
    },
  },
  { name: 'payment-rate', limitPerMinute: 30, match: RESULT_2C2P }, // each one costs a question to WooCommerce
  { name: 'payment-forgery', match: RESULT_2C2P, unless: isResultOfOrder }, // 2C2P: CVE-2026-132063

  // ---------- Attack text ----------
  ...ATTACKS.map(({ name, isMatch }) => ({
    name,
    match: {
      suspicious: true,
      any: [{ field: { '*': isMatch }, except: PASSWORDS }, { file: isMatch }, { path: isMatch }],
    },
    // A real payment must never be lost, and a gateway may send back the name of a product with HTML
    logOnlyWhen: name === 'script-injection' ? { paymentResult: true } : [],
  })),
  {
    name: 'header-attack', // some plugins save cookies and headers, or use them in the database
    appliesToStaff: true,
    match: { suspicious: true, header: { '*': isAttack }, except: HARMLESS_HEADERS },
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
    match: {
      order: true,
      any: [
        { field: [[PERSONAL_DATA, (value) => value.length > 200 || /[<>\r\n\0]/.test(value)]] },
        { field: [[PERSONAL_DATA, /https?:\/\/|www\./i]], except: ['*company', '*email'] },
        { field: { order_comments: /<[a-z!/]/i } }, // WooCommerce shows HTML in a note to staff: CVE-2024-9944
      ],
    },
    message:
      'A name, address, phone number or note contains a link or an unsupported character. Please correct it and try again.',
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
      { method: 'POST', path: ['*/wp-json/contact-form-7/*', '*/admin-post.php*', '*/wp-comments-post.php'] },
      { body: [[PAGE_FORMS, '*']] },
      { body: { action: FORM_ACTIONS } },
    ],
  },
];
