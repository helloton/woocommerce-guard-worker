/** A stand-in for a WooCommerce store behind the Worker */
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { expect, vi } from 'vitest';
import worker from '../../src/index.js';
import { multipart, toBytes } from './forms.js';

export const STORE = 'https://www.example.com';
export const AJAX = '/wp-admin/admin-ajax.php';
export const POST = '/wp-admin/admin-post.php';
export const FEEDBACK = '/wp-json/contact-form-7/v1/contact-forms/5/feedback';
export const SERVER_IP = '192.0.2.10';
export const SESSION = 'wp_woocommerce_session_abc=1; woocommerce_items_in_cart=1';
export const CUSTOMER = { origin: STORE, referer: STORE + '/checkout/', cookie: SESSION };
export const MEMBER = { ...CUSTOMER, cookie: SESSION + '; wordpress_logged_in_x=customer' };
export const ADMIN_COOKIE = `wordpress_sec_${'a'.repeat(32)}=x; `;
export const THAI_NAME = '\u0e2a\u0e21\u0e0a\u0e32\u0e22 \u0e43\u0e08\u0e14\u0e35';

/** A background request and a part of the REST API that visitors of this store may use, for tests of what is in them */
export const ACTION = 'my_plugin_show';
export const API = '/wp-json/my-plugin/v1/items';

export const SITES = {
  '*': { serverIPs: [SERVER_IP, '2001:db8::10'] },
  'example.com': {
    mode: 'block',
    uploadTypes: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'pdf'],
    visitorActions: [ACTION],
    visitorApis: ['my-plugin/*', 'wc/store/*', 'wc/v3/*'],
  },
};

/**
 * What WordPress received, and its answers that differ from "store page" as { path: () => Response }.
 * Orders are { number: { key, status } }, and orderChecks holds each question of the Worker about an order.
 * Without a shop, members are not kept out of wp-admin.
 */
const EMPTY = () => ({ requests: [], staffChecks: [], orders: {}, orderChecks: [], answers: {}, hasShop: true });
export const wordpress = EMPTY();

/** A member of staff in wp-admin, and on a page of the store, where browsers do not send the admin cookie */
export const STAFF = { ...CUSTOMER, cookie: ADMIN_COOKIE + 'wordpress_logged_in_x=STAFF' };
export const STAFF_ON_PAGE = { ...CUSTOMER, cookie: 'wordpress_logged_in_x=STAFF' };

/** What the Worker wrote to the log */
export const log = { warnings: [], errors: [] };

/** Every test starts with an empty store and an empty log, see setup.js */
export function openStore() {
  Object.assign(wordpress, EMPTY());
  Object.assign(log, { warnings: [], errors: [] });
  vi.spyOn(console, 'warn').mockImplementation((entry) => log.warnings.push(entry));
  vi.spyOn(console, 'error').mockImplementation((entry) => log.errors.push(entry));
  vi.spyOn(globalThis, 'fetch').mockImplementation(answerLikeWordPress);
  vi.spyOn(caches, 'open').mockResolvedValue(createCache());
  vi.spyOn(Date, 'now').mockReturnValue(Date.now()); // limits count per minute, and a new minute must not start in a test
}

/** A cache in memory, because the one of the test runtime needs milliseconds for each answer */
function createCache() {
  const saved = new Map();
  return {
    match: async (key) => (saved.has(key) ? new Response(saved.get(key)) : undefined),
    put: async (key, response) => void saved.set(key, await response.text()),
  };
}

async function answerLikeWordPress(input, init) {
  const request = new Request(input, init);
  const { pathname, search, searchParams } = new URL(request.url);
  const role = /wordpress_logged_in_\w+=(STAFF|customer)/.exec(request.headers.get('cookie'))?.[1];
  if (pathname.startsWith('/wp-admin/') && !request.headers.has('cf-ray')) {
    const page = /[\w-]+(?=\.php$)/.exec(pathname)[0];
    wordpress.staffChecks.push(page);
    if (request.redirect !== 'manual') return new Response('login page'); // a followed redirect also ends in 200
    return openAdminPage(page, role);
  }
  if (search === '?wp-edge-guard=staff') {
    wordpress.staffChecks.push('admin bar');
    return new Response(showAdminBar(role));
  }
  if (pathname.includes('/order-pay/') && request.headers.get('user-agent') === 'WP Edge Guard') {
    wordpress.orderChecks.push(pathname + search);
    return wordpress.answers[pathname]?.() ?? showOrder(/\d+/.exec(pathname)[0], searchParams.get('key'));
  }
  wordpress.requests.push({
    method: request.method,
    path: pathname + search,
    body: new Uint8Array(await request.arrayBuffer()),
  });
  return wordpress.answers[pathname]?.() ?? new Response('store page');
}

/** WooCommerce sends customers to their account. Without it, every member can open the own profile, but no list of posts. */
function openAdminPage(page, role) {
  if (role === 'STAFF') return new Response('page of wp-admin');
  if (role === undefined || wordpress.hasShop) return new Response(null, { status: 302, headers: { location: '/' } });
  return new Response('page of wp-admin', { status: page === 'profile' ? 200 : 403 });
}

/** The black bar on a page. WooCommerce hides it from customers. */
function showAdminBar(role) {
  if (role === undefined || (role === 'customer' && wordpress.hasShop)) return '<main></main>';
  const items = role === 'STAFF' ? ['new-content', 'my-account'] : ['my-account'];
  return `<div id="wpadminbar">${items.map((id) => `<li id='wp-admin-bar-${id}' class="menupop"></li>`).join('')}</div>`;
}

/** The page for the payment of an order. WooCommerce shows the same error for every wrong key. */
function showOrder(number, key) {
  const { key: secret, status } = wordpress.orders[number] || {};
  const showError = (text) =>
    new Response(`<main><ul class="woocommerce-error" role="alert">\n<li>${text}</li>\n</ul></main>`);
  if (key !== secret) return showError('Sorry, this order is invalid.');
  return status === 'waiting' ? new Response('<ul class="order_details"></ul>') : showError(`Your order is ${status}.`);
}

let visitors = 0;

/** The address of a new visitor. Every request comes from another one, unless a test gives an IP. */
export function newIp() {
  visitors++;
  return `10.${(visitors >> 16) & 255}.${(visitors >> 8) & 255}.${visitors & 255}`;
}

/** Turns the short options of a test into a body and its type */
function buildBody({ form, json, files, raw, type }) {
  if (form !== undefined) {
    const body = typeof form === 'string' ? form : new URLSearchParams(form).toString();
    return { body: toBytes(body), type: 'application/x-www-form-urlencoded; charset=UTF-8' };
  }
  if (json !== undefined) return { body: toBytes(JSON.stringify(json)), type: 'application/json' };
  if (files) return multipart(files);
  return { body: raw === undefined ? undefined : toBytes(raw), type };
}

async function sendInPieces(writer, data) {
  try {
    for (let at = 0; at < data.length; at += 65536) await writer.write(data.subarray(at, at + 65536));
    await writer.close();
  } catch {
    // The Worker answered before it had read everything
  }
}

/**
 * Sends one request through the Worker
 *
 * @param {string} path
 * @param {object} [options] form | json | files | raw + type, and method, headers, country, ip, cf, env, host, hideSize
 */
export async function send(path, options = {}) {
  const {
    method,
    headers = {},
    country = 'TH',
    ip = newIp(),
    cf = { country, asn: 1 },
    env = { SITES },
    host = STORE,
    hideSize,
  } = options;
  const { body, type } = buildBody(options);

  const allHeaders = new Headers({ 'user-agent': 'Mozilla/5.0', 'cf-ray': 'abc123-BKK' });
  if (ip) allHeaders.set('cf-connecting-ip', ip);
  if (type) allHeaders.set('content-type', type);
  if (body && !hideSize) allHeaders.set('content-length', String(body.length));
  for (const [name, value] of Object.entries(headers)) allHeaders.set(name, value);

  const stream = hideSize && new IdentityTransformStream();
  const writer = stream && stream.writable.getWriter();
  if (writer) sendInPieces(writer, body);

  const request = new Request(host + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: allHeaders,
    body: stream ? stream.readable : body,
    redirect: 'manual',
    cf,
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  const text = new TextDecoder().decode(await response.arrayBuffer());
  if (writer) await writer.abort().catch(() => {}); // the runtime also drops what was not read

  const stopped = log.warnings.at(-1)?.guard === 'blocked' && text !== 'store page';
  return {
    rule: stopped ? log.warnings.at(-1).rule : 'passed',
    status: response.status,
    headers: response.headers,
    text,
    sent: body,
  };
}

/** The request must reach the store, and the store must receive exactly what was sent */
export async function expectPass(path, options) {
  const { rule, text, sent } = await send(path, options);
  expect(rule).toBe('passed');
  expect(text).toBe('store page');
  expect(log.errors).toEqual([]);

  const { pathname, search } = new URL(STORE + path);
  const received = wordpress.requests.at(-1);
  expect(received.path).toBe(pathname + search);
  expect(received.body.length).toBe(sent ? sent.length : 0);
  if (sent) expect(crypto.subtle.timingSafeEqual(received.body, sent)).toBe(true);
}

/** The request must be stopped by this rule and never reach the store */
export async function expectStop(rule, path, options) {
  const requestsBefore = wordpress.requests.length;
  const result = await send(path, options);
  expect(result.rule).toBe(rule);
  expect(wordpress.requests).toHaveLength(requestsBefore);
  return result;
}
