/**
 * The rules, from top to bottom. The first one that matches decides.
 *
 * Every condition in a match must be true. In a list of matches, one is enough.
 * Conditions, values and options are described in docs/rules.md.
 */
const PASSWORDS = /pass(word)?\d?(_|$)|pwd/i;
const PERSONAL_DATA = /(^|_)(first_name|last_name|company|city|state|postcode|phone|email)$/;
const RUNS_ON_SERVER =
  /\.(php\d?|phtml|phar|pht|phps|cgi|pl|py|sh|asp|aspx|jsp|exe|html?|xhtml|svg|js|htaccess|ini)(?!\w)/i;

/**
 * A rule for any text that a visitor can send: fields except passwords, names of files, and the path.
 * In payment results the text is only recorded.
 */
function attackText(name, patterns) {
  return {
    name,
    match: [{ field: { '*': patterns }, except: PASSWORDS }, { file: patterns }, { path: patterns }],
    logOnlyWhen: { paymentResult: true },
  };
}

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
  { name: 'form-format', match: [{ problem: 'form-format' }, { field: { 'wc-ajax': /[^\w-]/ } }] },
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
      { header: { 'x-wcpay-platform-checkout-user': '*' } }, // WooPayments: CVE-2023-28121
    ],
  },
  { name: 'rest-route', match: { field: { rest_route: '*' } } }, // REST API through a form or an encoded query
  { name: 'method-override', match: { path: '*/wp-json/*', header: { 'x-http-method-override': '*' } } },
  {
    name: 'user-scan', // collects the names of accounts, to guess their passwords later
    match: [
      { query: { author: /^[\d\s,-]+$/ }, not: { path: '/wp-admin/*' } },
      { path: '*/wp-json/wp/v2/users*', not: { header: { authorization: '*' } } },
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
    name: 'payment-result-misuse',
    match: { paymentResult: true, body: [[['add-to-cart', 'woocommerce-*-nonce'], '*']] },
  },

  // ---------- Attack text in any field ----------
  attackText('script-injection', [
    /<\s{0,20}\/?\s{0,20}(script|iframe|object|embed|svg|math|link|meta|base|form|style)\b/i, // tags that run or load code
    /<[a-z][^>]{0,500}[\s"'/]on[a-z]{3,20}\s{0,20}=/i, // <img onerror=
    /\bon(error|load|click|focus|mouseover|toggle|pointer\w{2,8}|animation\w{3,9})\s*=\s*["'\w]/i, // onload= that breaks out of a tag
    /\b(j\s?a\s?v\s?a|v\s?b)\s?s\s?c\s?r\s?i\s?p\s?t\s*:/i, // javascript:
  ]),
  attackText('sql-injection', [
    /(\b|\d)union(\s|\(|\*\/|\/\*!\d*|\/\*.{0,100}?\*\/){1,20}((all|distinct)(\s|\(|\*\/|\/\*!\d*|\/\*.{0,100}?\*\/){1,20})?select\b/i, // union select
    /\(\s*select\s*(\*|\(|@@|0x|null\b|\d+\s*(,|from\b|where\b|--|#|limit\b)|[\w.`]+\s*\()/i, // (select ...
    /\b(sleep|benchmark|pg_sleep)\s*\(\s*[\d(]/i, // sleep(5)
    /\b(extractvalue|updatexml|load_file)\s*\(/i,
    /\binformation_schema\b|\binto\s+(out|dump)file\b|\bwaitfor\s+delay\b|\bdrop\s+table\b/i,
    /['"`]\s{0,20}\){0,5}\s{0,20}(or|and)\s{1,20}\({0,5}\s{0,20}(?<quote>['"`]?)(?<word>\w+)\k<quote>\s*(=|like\b)\s*\k<quote>?\k<word>\b/i, // ' or 1=1
  ]),
  attackText('path-traversal', [
    /(^|[/\\=\s"'])\.\.[/\\]/, // ../
    /\/etc\/(passwd|shadow)|\bwp-config\b/i,
    /\b(php|phar|zip|data|expect|glob|file|gopher|dict):\/\//i,
  ]),
  attackText('php-code', [
    /<\?(php|=)/i,
    /\b(shell_exec|passthru|proc_open|call_user_func(_array)?|create_function|file_put_contents|base64_decode|gzinflate|str_rot13|phpinfo)\s*\(/i,
    /\b(eval|assert|system|exec|popen)\s*\(\s*(['"$]|\w+\s*\()/i,
  ]),
  attackText('object-injection', /(^|[;{"'\s&=|:])[OC]:\+?\d+:"[\w\\]+":\d+:/), // serialized PHP object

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
    name: 'form-rate',
    limitPerMinute: 20,
    match: [
      { file: /./ },
      { method: 'POST', query: { 'wc-ajax': 'apply_coupon' } },
      { method: 'POST', path: ['*/wp-json/contact-form-7/*', '*/admin-post.php'] },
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
