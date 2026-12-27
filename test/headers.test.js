/** Cookies and other headers, which every page view carries */
import { describe, expect, it } from 'vitest';
import { CUSTOMER, SESSION, STORE, expectPass, expectStop, send, wordpress } from './support/store.js';

const LOGIN_ATTACK =
  'wordpress_logged_in_1=' + encodeURIComponent('" AND (SELECT 1 FROM (SELECT(SLEEP(5)))A) AND "1"="1');

/** What the browser of a real customer sends */
const PHONE = {
  'user-agent':
    'Mozilla/5.0 (Linux; Android 16; SM-S931B Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/150.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.1;]',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7',
  'sec-ch-ua': '"Android WebView";v="150", "Not;A=Brand";v="24", "Chromium";v="150"',
  'sec-ch-ua-platform': '"Android"',
  'cf-visitor': '{"scheme":"https"}',
  'x-forwarded-for': '203.0.113.5, 198.51.100.7',
  cookie: [
    SESSION,
    'sbjs_first=typ%3Dorganic%7C%7C%7Csrc%3Dgoogle%7C%7C%7Cmdm%3Dorganic%7C%7C%7Ccmp%3D%28none%29',
    'sbjs_udata=vst%3D1%7C%7C%7Cuag%3DMozilla%2F5.0%20%28Linux%3B%20Android%2016%29%20%28KHTML%2C%20like%20Gecko%29',
    'pys_landing_page=https://www.example.com/shop/?utm_source=facebook&utm_campaign=select%20union%20day',
    'recently_viewed=a%3A2%3A%7Bi%3A0%3Bi%3A12%3Bi%3A1%3Bs%3A2%3A%22CO%22%3B%7D',
    'consent={"ads":true,"text":"yes or no = ok"}',
    'cf_clearance=AbC_123.def-1798270000-1.2.1.1-XyZ',
  ].join('; '),
};

describe('attack text', () => {
  it.each([
    ['login cookie, WP Fastest Cache: CVE-2023-6063', { cookie: LOGIN_ATTACK }],
    ['serialized object in a cookie', { cookie: 'a=1; cart=O%3A8%3A%22stdClass%22%3A0%3A%7B%7D' }],
    ['name of the browser', { 'user-agent': '<script>alert(1)</script>' }],
    ['address of the visitor', { 'x-forwarded-for': "' or sleep(5)#" }],
    ['header that few programs use', { 'client-ip': "1' union select 1" }],
    ['page that the visitor came from', { referer: 'https://a.example/?q=%3Cscript%3E' }],
  ])('is found in a page view: %s', async (_, headers) => {
    await expectStop('header-attack', '/', { headers });
    expect(wordpress.staffChecks).toEqual([]);
  });

  it.each([
    ['cookie', { cookie: LOGIN_ATTACK }],
    ['encoded cookie', { cookie: 'wordpress_logged_in_1=%3Cscript%3E' }],
    ['name of the browser', { cookie: 'wordpress_logged_in_1=x', 'user-agent': '<script>' }],
  ])('does not reach WordPress through the question who is staff: %s', async (_, headers) => {
    const options = { form: { a: 'x'.repeat(70000), b: '<script>' }, headers: { ...CUSTOMER, ...headers } };
    await expectStop('script-injection', '/', options);
    expect(wordpress.staffChecks).toEqual([]);
  });
});

it('attack text in a header is also stopped for staff', async () => {
  const headers = { cookie: 'wordpress_logged_in_1=STAFF', 'client-ip': '<script>' };
  await expectStop('header-attack', '/', { headers });
});

describe('a header that was searched before is not searched again', () => {
  it('but an attack is stopped every time', async () => {
    const attack = { headers: { ...PHONE, 'client-ip': "' or sleep(5)#" } };
    for (let i = 0; i < 3; i++) {
      await expectPass('/shop/', { headers: PHONE });
      await expectStop('header-attack', '/shop/', attack);
    }
  });

  it('and an attack next to it is still found, in another header and in a form', async () => {
    await expectPass('/shop/', { headers: PHONE });
    await expectStop('header-attack', '/shop/', { headers: { ...PHONE, referer: 'https://a.example/<script>' } });
    await expectStop('script-injection', '/shop/', { form: { a: '<script>' }, headers: PHONE });
  });

  it('also when there were very many of them', async () => {
    const many = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => ['x-number-' + i, 'value ' + i]));
    for (let i = 0; i < 3; i++) {
      expect((await send('/shop/', { headers: many })).rule).toBe('passed');
      await expectStop('header-attack', '/shop/', { headers: { 'x-number-1': '<script>' } });
    }
  });

  it('and the parts of two headers make no attack together', async () => {
    await expectPass('/shop/', { headers: { 'x-first': 'union', 'x-second': 'select' } });
  });
});

describe('real browsers', () => {
  it.each([
    ['Google', 'https://www.google.com/'],
    ['the Facebook app', 'http://m.facebook.com/'],
    ['the Gmail app', 'android-app://com.google.android.gm/'],
    ['a search on this site', STORE + '/?s=%E0%B8%81%E0%B8%A3%E0%B8%B0&post_type=product'],
  ])('may come with many cookies from %s', async (_, referer) => {
    await expectPass('/product/bag/', { headers: { ...PHONE, referer } });
  });

  it('may show a local page of an app', async () => {
    await expectPass('/', { form: { a: '1' }, headers: { ...PHONE, origin: 'file://' } });
  });
});
