/** The rule language that docs/rules.md describes */
import { describe, expect, it } from 'vitest';
import { SITES, STORE, log, send } from './support/store.js';

/** Sends a request to a store that has one more rule */
async function tryRule(rule, path, options) {
  const env = {
    SITES: { ...SITES, 'example.com': { ...SITES['example.com'], extraRules: [{ name: 'my-rule', ...rule }] } },
  };
  return send(path, { ...options, env });
}

async function isStopped(match, path, options) {
  const { rule } = await tryRule({ match }, path, options);
  expect(['my-rule', 'passed']).toContain(rule);
  return rule === 'my-rule';
}

describe('conditions', () => {
  it.each([
    ['path', { path: '/vip/*' }, '/vip/a?x=1', '/shop/?x=1'],
    ['encoded path', { path: '/vip/*' }, '/v%69p/a?x=1', '/v%69a/?x=1'],
    ['query', { query: { coupon: 'VIP*' } }, '/?coupon=vip2026', '/?coupon=other'],
    ['several fields', { query: { a: '1', b: '2' } }, '/?a=1&b=2', '/?a=1&b=3'],
    ['field with keys', { query: { filter: 'x' } }, '/?filter[color]=x', '/?filters=x'],
    ['field with one key', { query: { 'filter[color]': 'x' } }, '/?filter[color]=x', '/?filter[size]=x'],
    ['name in any letter case', { query: { Coupon: 'x' } }, '/?cOUPON=x', '/?coupons=x'],
    ['one of several names', { query: [[['a', 'b_*'], 'x']] }, '/?b_1=x', '/?b=x'],
    ['second field with the same name', { query: { a: 'x' } }, '/?a=1&a=x', '/?a=1&a=2'],
    ['name that starts with a bracket', { query: { '_a]': 'x' } }, '/?[a]=x', '/?a=x'],
    ['pattern for a name', { query: [[/^ref_\d+$/, '*']] }, '/?ref_12=a', '/?ref_a=a'],
    ['encoded value', { query: { a: 'secret' } }, '/?a=%2573ecret', '/?a=public'],
    ['one of two matches', [{ query: { a: '1' } }, { query: { b: '1' } }], '/?b=1', '/?c=1'],
    ['any', { path: '/vip/*', any: [{ query: { a: '1' } }, { query: { b: '1' } }] }, '/vip/?b=1', '/vip/?c=1'],
    ['not', { query: { a: '*' }, not: { query: { b: '1' } } }, '/?a=1', '/?a=1&b=1'],
    ['except', { query: { '*': 'word' }, except: ['safe*'] }, '/?a=word', '/?safe_a=word'],
    ['test', { test: (visit) => visit.query.all.length > 2 }, '/?a&b&c', '/?a&b'],
    ['size', { size: 0, query: { a: '1' } }, '/?a=1', '/?a=2'],
  ])('%s', async (_, match, yes, no) => {
    expect(await isStopped(match, yes)).toBe(true);
    expect(await isStopped(match, no)).toBe(false);
  });

  it.each([
    ['host', { host: 'www.*' }, {}, { host: 'https://example.com' }],
    ['country', { country: ['CN', 'RU'] }, { country: 'CN' }, {}],
    ['asn', { asn: 666 }, { cf: { asn: 666 } }, {}],
    ['cf', { cf: { tlsVersion: 'TLSv1.*' } }, { cf: { tlsVersion: 'TLSv1.1' } }, { cf: undefined }],
    [
      'several facts in cf',
      { cf: { tlsVersion: 'TLSv1.1', colo: 'BKK' } },
      { cf: { tlsVersion: 'TLSv1.1', colo: 'BKK' } },
      { cf: { tlsVersion: 'TLSv1.3', colo: 'BKK' } },
    ],
    ['ip', { ip: '192.0.2.*' }, { ip: '192.0.2.7' }, {}],
    ['agent', { agent: '*sqlmap*' }, { headers: { 'user-agent': 'x SQLMap/1.0' } }, {}],
    ['cookie', { cookie: '*blocked=1*' }, { headers: { cookie: 'a=1; blocked=1; b=2' } }, {}],
    ['referer', { referer: 'https://evil.example/*' }, { headers: { referer: 'https://evil.example/a' } }, {}],
    [
      'header',
      { header: { 'x-a': '*', 'x-b': '2' } },
      { headers: { 'x-a': '1', 'x-b': '2' } },
      { headers: { 'x-b': '2' } },
    ],
    ['method', { method: ['PUT', 'DELETE'] }, { method: 'DELETE' }, {}],
    ['type', { type: 'application/json' }, { json: { a: 1 } }, { form: { a: '1' } }],
    ['body', { body: { note: 'x' } }, { form: { note: 'x' } }, { form: { note: 'y' } }],
    ['field', { field: { a: '1', note: 'x' } }, { form: { note: 'x' } }, { form: { other: 'x' } }],
    ['size', { size: { above: 1000 } }, { form: { b: 'x'.repeat(2000) } }, { form: { b: 'x' } }],
    ['file', { file: '*.gif' }, { files: [['f', 'x', 'a.GIF']] }, { files: [['f', 'x', 'a.jpg']] }],
    [
      'order',
      { order: 'direct' },
      { form: { woocommerce_pay: '1' }, headers: { origin: STORE } },
      { form: { pay: '1' } },
    ],
    ['sameSite', { sameSite: false }, {}, { headers: { origin: STORE } }],
    [
      'paymentResult',
      { paymentResult: true, body: { status: 'x' } },
      { form: { status: 'x' }, path: '/?wc-api=A' },
      { form: { status: 'x' } },
    ],
  ])('%s', async (_, match, yes, no) => {
    expect(await isStopped(match, yes.path || '/?a=1', yes)).toBe(true);
    expect(await isStopped(match, '/?a=1', no)).toBe(false);
  });
});

describe('values', () => {
  it.each([
    ['text in any letter case', 'Secret', 'SECRET', 'secrets'],
    ['text with a start', 'ab*', 'abc', 'cab'],
    ['text with an end', '*ab', 'cab', 'abc'],
    ['text with start and end that may not overlap', 'ab*ba', 'abba', 'aba'],
    ['text with parts in order', '*one*two*', '-one-two-', '-two-one-'],
    ['any text', '*', '', null],
    ['number', 5, '5', '55'],
    ['regular expression', /^\d+$/, '12', '1a'],
    ['regular expression with a g flag', /x/g, 'x', 'y'],
    ['regular expression as text, for the SITES variable', { regex: '^VIP\\d+$' }, 'vip12', 'vip'],
    ['one of several', ['x', /^y+$/, 'z*'], 'yyy', 'w'],
    ['one of several texts in any letter case', ['Ab', 'cd'], 'CD', 'abcd'],
    ['above', { above: 10 }, '11', '10'],
    ['below', { below: 10 }, '9', '10'],
    ['above and below', { above: 10, below: 20 }, '15', '20'],
    ['number, but not a word', { above: 10 }, '50', 'abc'],
    ['function', (value, visit) => value === visit.country, 'TH', 'US'],
  ])('%s', async (_, want, yes, no) => {
    const match = { query: { a: want } };
    // Twice, because a rule must give the same answer every time
    expect(await isStopped(match, '/?a=' + yes)).toBe(true);
    expect(await isStopped(match, '/?a=' + yes)).toBe(true);
    if (no !== null) expect(await isStopped(match, '/?a=' + no)).toBe(false);
  });
});

describe('options', () => {
  it('limitPerMinute, message and status', async () => {
    const rule = { limitPerMinute: 2, match: { query: { a: '1' } }, message: 'One moment please.', status: 503 };
    const visit = () => tryRule(rule, '/?a=1', { ip: '192.0.2.50' });
    expect((await visit()).rule).toBe('passed');
    expect((await visit()).rule).toBe('passed');
    const third = await visit();
    expect(third).toMatchObject({ rule: 'my-rule', status: 503 });
    expect(third.text).toContain('One moment please.');
  });

  it('logOnlyWhen', async () => {
    const rule = { match: { query: { a: '1' } }, logOnlyWhen: { country: 'TH' } };
    expect((await tryRule(rule, '/?a=1')).rule).toBe('passed');
    expect((await tryRule(rule, '/?a=1', { country: 'US' })).rule).toBe('my-rule');
    expect(log.warnings.map(({ guard }) => guard)).toEqual(['would-block', 'blocked']);
  });

  it('a rule that only records does not hide a later rule that stops', async () => {
    const extraRules = [
      { name: 'first-note', mode: 'log', match: { query: { a: '*' } } },
      { name: 'second-note', mode: 'log', match: { query: { a: '*' } } },
      { name: 'stop', match: { query: { a: 'bad' } } },
    ];
    const env = { SITES: { 'example.com': { mode: 'block', extraRules } } };
    expect((await send('/?a=good', { env })).rule).toBe('passed');
    expect((await send('/?a=bad', { env })).rule).toBe('stop');
    expect(log.warnings.map(({ rule }) => rule)).toEqual(['first-note', 'stop']);
  });
});
