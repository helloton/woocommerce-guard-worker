/**
 * Every attack, hidden in every way, in every place of a request, from every kind of visitor.
 * One weak combination would be a way around the rules, so all of them are tried.
 */
import { describe, expect, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import { AJAX, CUSTOMER, THAI_NAME, send } from './support/store.js';

const ATTACKS = {
  script: '<script>x()</script>',
  sql: "1' UNION SELECT user FROM wp_users",
  path: '../../etc/passwd',
  'internal address': 'http://169.254.169.254/latest',
  php: '<?php system($_GET[1]); ?>',
  object: 'O:8:"stdClass":1:{s:1:"a";i:1;}',
};

const replaceAll = (text, write) => text.replace(/[^\w\s]/g, (char) => write(char.charCodeAt(0)));
const hex = (code, length = 2) => code.toString(16).padStart(length, '0');

/** Ways to hide special characters from a filter. Browsers, PHP or plugins turn them back. */
const HIDINGS = {
  plain: (text) => text,
  percent: (text) => replaceAll(text, (code) => '%' + hex(code)),
  'percent for letters too': (text) => text.replace(/[^\s]/g, (char) => '%' + hex(char.charCodeAt(0))),
  '\\u0000': (text) => replaceAll(text, (code) => '\\u' + hex(code, 4)),
  '\\x00': (text) => replaceAll(text, (code) => '\\x' + hex(code)),
  '&#0;': (text) => replaceAll(text, (code) => `&#${code};`),
  '&#x0;': (text) => replaceAll(text, (code) => `&#x${hex(code)};`),
  // PHP reads a serialized object only in the right letter case
  'mixed letter case': (text) =>
    /O:8/.test(text) ? text : text.replace(/[a-z]/gi, (c, i) => (i % 2 ? c.toLowerCase() : c.toUpperCase())),
  'text around it': (text) => `${THAI_NAME} 100% "cotton" ${text} \u{1f45c} <3 & more`,
};

/** Each way alone, and each pair of ways on top of each other */
const HIDDEN = Object.entries(HIDINGS).flatMap(([outer, hide]) =>
  Object.entries(HIDINGS)
    .filter(([inner]) => outer !== 'plain' || inner === 'plain')
    .map(([inner, hideFirst]) => [
      inner === 'plain' ? outer : `${inner}, then ${outer}`,
      (text) => hide(hideFirst(text)),
    ]),
);

const query = (name, value) => '/?' + new URLSearchParams([[name, value]]);
const FILE = ['slip', 'x', 'slip.jpg'];

/** Every place where WordPress or a plugin may read text */
const PLACES = {
  'address, value': (text) => [query('s', text)],
  'address, name': (text) => [query(text, '1')],
  'address, path': (text) => ['/shop/' + encodeURIComponent(text)],
  'form, value': (text) => [AJAX, { form: { action: 'x', note: text } }],
  'form, name': (text) => [AJAX, { form: { action: 'x', [text]: '1' } }],
  'form, list': (text) => [AJAX, { form: { action: 'x', 'a[b][]': text } }],
  'form, second of two equal names': (text) => [
    AJAX,
    {
      form: [
        ['a', '1'],
        ['a', text],
      ],
    },
  ],
  'JSON, value': (text) => ['/wp-json/x/v1/y', { json: { a: [{ b: text }] } }],
  'JSON, name': (text) => ['/wp-json/x/v1/y', { json: { a: { [text]: 1 } } }],
  'JSON inside a form': (text) => [AJAX, { form: { data: JSON.stringify({ a: { b: text } }) } }],
  'form with files, value': (text) => [AJAX, { files: [['note', text], FILE] }],
  'plain text': (text) => ['/wp-json/x/v1/y', { raw: text, type: 'text/plain' }],
  cookie: (text) => ['/', { headers: { cookie: 'a=' + encodeURIComponent(text) } }],
  'browser name': (text) => ['/', { headers: { 'user-agent': encodeURIComponent(text) } }],
  'other header': (text) => ['/', { headers: { 'x-any': encodeURIComponent(text) } }],
};

const IN_HEADERS = ['cookie', 'browser name', 'other header'];

const login = (value, more) => ({
  ...CUSTOMER,
  cookie: `${CUSTOMER.cookie}; ${more ?? ''}wordpress_logged_in_ab=${value}`,
});

const VISITORS = {
  guest: {},
  'customer with a cart': CUSTOMER,
  'customer with an account': login('customer'),
  'visitor with a false staff cookie': login('nobody', `wordpress_sec_${'a'.repeat(32)}=x; `),
  'staff who followed a link': { ...login('STAFF'), 'sec-fetch-site': 'cross-site' },
};

/** Sends all requests one after another and returns those with the wrong result */
async function findMistakes(requests, isRight) {
  const mistakes = [];
  for (const [name, [path, options = {}], visitor] of requests) {
    const headers = { ...visitor, ...options.headers };
    headers.cookie = [visitor.cookie, options.headers?.cookie].filter(Boolean).join('; ');
    const { rule } = await send(path, { ...options, headers });
    if (!isRight(rule)) mistakes.push(`${name}: ${rule}`);
  }
  return mistakes;
}

const isStopped = (rule) => rule !== 'passed';
const isPassed = (rule) => rule === 'passed';
const attacks = Object.entries(ATTACKS);
const places = Object.entries(PLACES);

describe('an attack is stopped however it is hidden', () => {
  it.each(places)('in %s', async (_, place) => {
    const requests = attacks.flatMap(([attack, text]) =>
      HIDDEN.map(([hiding, hide]) => [`${attack}, ${hiding}`, place(hide(text)), CUSTOMER]),
    );
    expect(await findMistakes(requests, isStopped)).toEqual([]);
  });
});

describe('an attack is stopped whoever sends it', () => {
  it.each(Object.entries(VISITORS))('%s', async (_, visitor) => {
    const requests = attacks.flatMap(([attack, text]) =>
      places.flatMap(([where, place]) => [
        [`${attack}, ${where}`, place(text), visitor],
        [`${attack}, ${where}, hidden`, place(HIDINGS['\\u0000'](HIDINGS.percent(text))), visitor],
      ]),
    );
    expect(await findMistakes(requests, isStopped)).toEqual([]);
  });

  it('confirmed staff may send it from a page of the store, but never in a header', async () => {
    const requests = attacks.flatMap(([attack, text]) =>
      places.map(([where, place]) => [`${attack}, ${where}`, place(text), login('STAFF')]),
    );
    const inHeader = (request) => IN_HEADERS.some((where) => request[0].endsWith(', ' + where));
    expect(await findMistakes(requests.filter(inHeader), isStopped)).toEqual([]);
    expect(
      await findMistakes(
        requests.filter((request) => !inHeader(request)),
        isPassed,
      ),
    ).toEqual([]);
  });
});

describe('an attack is stopped whatever is around it', () => {
  const many = Array.from({ length: 1900 }, (_, i) => ['field' + i, 'black']);
  const long = `${THAI_NAME} loves the "Slim" (black) at 590.- `.repeat(2500);

  it.each([
    ['after 1,900 fields', (text) => [AJAX, { form: [...many, ['note', text]] }]],
    ['in the middle of a long text', (text) => [AJAX, { form: { note: long + text + long } }]],
    [
      'after a file of 9 MB',
      (text) => [
        AJAX,
        {
          files: [
            ['slip', randomBytes(9 << 20), 'a.jpg'],
            ['note', text],
          ],
        },
      ],
    ],
    ['in a body of unknown size', (text) => [AJAX, { form: { note: text }, hideSize: true }]],
    ['in files and fields of unknown size', (text) => [AJAX, { files: [FILE, ['note', text]], hideSize: true }]],
    ['in an address with a harmless form', (text) => [query('s', text), { form: { note: 'black' } }]],
    [
      'in a list inside JSON inside a list',
      (text) => ['/wp-json/x/v1/y', { json: [[{ a: [JSON.stringify([text])] }]] }],
    ],
  ])('%s', async (_, wrap) => {
    const requests = attacks.map(([attack, text]) => [attack, wrap(text), CUSTOMER]);
    expect(await findMistakes(requests, isStopped)).toEqual([]);
  });

  it('in a body that does not match its type', async () => {
    const types = [
      'application/x-www-form-urlencoded',
      'Application/X-WWW-Form-URLEncoded; charset=x',
      'application/json',
      'application/json; charset=utf-8, text/html',
      'text/plain',
      'text/xml',
      'application/octet-stream',
      undefined,
    ];
    const bodies = {
      form: (text) => 'a=1&note=' + encodeURIComponent(text),
      JSON: (text) => JSON.stringify({ a: 1, note: text }),
      XML: (text) => `<?xml version="1.0"?><note>${text}</note>`,
      text: (text) => text,
    };
    const requests = attacks.flatMap(([attack, text]) =>
      Object.entries(bodies).flatMap(([kind, write]) =>
        types.map((type) => [`${attack}, ${kind} as ${type}`, [AJAX, { raw: write(text), type }], CUSTOMER]),
      ),
    );
    expect(await findMistakes(requests, isStopped)).toEqual([]);
  });
});

describe('an attack is stopped inside every kind of order', () => {
  const NONCE = ['woocommerce-process-checkout-nonce', 'abc'];
  const orders = {
    'checkout page': (field) => ['/?wc-ajax=checkout', { form: [NONCE, field] }],
    'checkout without JavaScript': (field) => [
      '/checkout/',
      { form: [NONCE, ['woocommerce_checkout_place_order', '1'], field] },
    ],
    'payment link': (field) => ['/checkout/order-pay/1/', { form: [['woocommerce_pay', '1'], field] }],
    'one-click order': (field) => [
      '/product/x/',
      { form: [['_yith_wocc_one_click', '1'], ['add-to-cart', '1'], field] },
    ],
    'block checkout': ([name, value]) => [
      '/wp-json/wc/store/v1/checkout',
      { json: { billing_address: { [name]: value } } },
    ],
  };
  const fields = [
    'billing_first_name',
    'billing_address_1',
    'order_comments',
    'billing_email',
    'payment_method',
    'extra[size][0]',
  ];

  it.each(Object.entries(orders))('%s', async (_, order) => {
    const requests = attacks.flatMap(([attack, text]) =>
      fields.map((field) => [`${attack} in ${field}`, order([field, text]), CUSTOMER]),
    );
    expect(await findMistakes(requests, isStopped)).toEqual([]);
    const ordinary = fields.map((field) => [field, order([field, `${THAI_NAME} 99/1 "A" (black)`]), CUSTOMER]);
    expect(await findMistakes(ordinary, isPassed)).toEqual([]);
  });
});

describe('ordinary text passes', () => {
  const TEXTS = [
    `${THAI_NAME} \u{1f45c} 100% "cotton"`,
    "men's #1 (M/L) = 590.- & more",
    'love it <3, size < 40 or > 42',
    'C:\\pictures\\bag.png -- see https://a.example/x?y=1&z=2',
    'Reunion selected: order by phone; or 1 pair = 590',
  ];

  it.each(places)('in %s, from every visitor, also when it was encoded', async (_, place) => {
    const visitors = { ...VISITORS, 'confirmed staff': login('STAFF') };
    const requests = Object.entries(visitors).flatMap(([who, visitor]) =>
      TEXTS.flatMap((text) => [
        [`${who}, ${text}`, place(text), visitor],
        [`${who}, ${text}, encoded`, place(encodeURIComponent(text)), visitor],
      ]),
    );
    expect(await findMistakes(requests, isPassed)).toEqual([]);
  });
});
