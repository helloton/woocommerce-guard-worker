/** A stand-in for a WooCommerce store behind the Worker */
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import worker from '../../src/index.js';
import { multipart, toBytes } from './forms.js';

export const STORE = 'https://www.example.com';
export const AJAX = '/wp-admin/admin-ajax.php';
export const SERVER_IP = '192.0.2.10';
export const SESSION = 'wp_woocommerce_session_abc=1; woocommerce_items_in_cart=1';
export const CUSTOMER = { origin: STORE, referer: STORE + '/checkout/', cookie: SESSION };
export const MEMBER = { ...CUSTOMER, cookie: SESSION + '; wordpress_logged_in_x=customer' };
export const THAI_NAME = '\u0e2a\u0e21\u0e0a\u0e32\u0e22 \u0e43\u0e08\u0e14\u0e35';

export const SITES = {
  '*': { serverIPs: [SERVER_IP, '2001:db8::10'] },
  'example.com': { mode: 'block', uploadTypes: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'pdf'] },
};

/** What WordPress received, and its answers that differ from "store page" as { path: () => Response } */
export const wordpress = { requests: [], staffChecks: [], answers: {} };

/** What the Worker wrote to the log */
export const log = { warnings: [], errors: [] };

beforeEach(() => {
  wordpress.requests = [];
  wordpress.staffChecks = [];
  wordpress.answers = {};
  log.warnings = [];
  log.errors = [];
  vi.spyOn(console, 'warn').mockImplementation((entry) => log.warnings.push(entry));
  vi.spyOn(console, 'error').mockImplementation((entry) => log.errors.push(entry));
  vi.spyOn(globalThis, 'fetch').mockImplementation(answerLikeWordPress);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now()); // limits count per minute, and a new minute must not start in a test
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function answerLikeWordPress(input, init) {
  const request = new Request(input, init);
  const { pathname, search } = new URL(request.url);
  const isMember = /=STAFF/.test(request.headers.get('cookie') || '');
  if (pathname === '/wp-admin/profile.php') {
    wordpress.staffChecks.push('profile');
    if (request.redirect !== 'manual') return new Response('login page'); // a followed redirect also ends in 200
    return isMember
      ? new Response('profile page')
      : new Response(null, { status: 302, headers: { location: '/my-account/' } });
  }
  if (search === '?woocommerce-guard=staff') {
    wordpress.staffChecks.push('admin bar');
    return new Response(isMember ? '<div id="wpadminbar"></div>' : '<main></main>');
  }
  wordpress.requests.push({
    method: request.method,
    path: pathname + search,
    body: new Uint8Array(await request.arrayBuffer()),
  });
  return wordpress.answers[pathname]?.() ?? new Response('store page');
}

let visitors = 0;

/** Every request comes from another visitor, unless a test gives an IP */
function nextIp() {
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
    ip = nextIp(),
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
  const text = await response.text();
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
