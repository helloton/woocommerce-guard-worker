/** Settings per store in the SITES variable, as docs/configuration.md describes them */
import { describe, expect, it } from 'vitest';
import { AJAX, CUSTOMER, expectPass, log, send, wordpress } from './support/store.js';

const SCRIPT = '/?s=%3Cscript%3E';
const PHP = '/?s=' + encodeURIComponent('<?php');
const PATH = '/?s=' + encodeURIComponent('../../x');

/** Sends a request and returns the rule that stopped it, or 'passed' */
const visit = async (SITES, path, options) => (await send(path, { ...options, env: { SITES } })).rule;

describe('finding the settings of a store', () => {
  const SITES = {
    '*': { uploadTypes: ['jpg'] },
    '*.two.test': { mode: 'block' },
    'one.test': { mode: 'block' },
    'shop.one.test': { mode: 'log' },
    'off.test': { mode: 'off' },
  };

  it.each([
    ['main name', 'https://one.test', 'script-injection'],
    ['subdomain', 'https://www.one.test', 'script-injection'],
    ['name that ends with a dot', 'https://www.one.test.', 'script-injection'],
    ['subdomain with its own settings', 'https://shop.one.test', 'passed'],
    ['below that subdomain', 'https://a.shop.one.test', 'passed'],
    ['name with *', 'https://any.two.test', 'script-injection'],
    ['similar name', 'https://xone.test', 'passed'],
    ['store that is switched off', 'https://off.test', 'passed'],
  ])('%s', async (_, host, rule) => {
    expect(await visit(SITES, SCRIPT, { host })).toBe(rule);
  });

  it('uses the settings under * for every store', async () => {
    const files = [['f', 'x', 'a.png']];
    expect(await visit(SITES, '/', { files, host: 'https://www.one.test' })).toBe('upload-type');
    expect(
      await visit({ ...SITES, 'one.test': { mode: 'block', uploadTypes: null } }, '/', {
        files,
        host: 'https://www.one.test',
      }),
    ).toBe('passed');
  });

  it('only records for a store without settings', async () => {
    const env = {};
    await expectPass(AJAX, { form: { action: 'fusion_get_widget_markup', note: '<script>' }, env });
    await expectPass(AJAX, { files: [['f', new Uint8Array(12 * 1048576), 'a.jpg']], env });
    expect(log.warnings).toMatchObject([
      { guard: 'would-block', rule: 'plugin-exploit' },
      { guard: 'would-block', rule: 'too-large' },
    ]);
  });

  it('does not even log for a store that is switched off', async () => {
    await visit(SITES, SCRIPT, { host: 'https://off.test' });
    expect(log.warnings).toEqual([]);
  });
});

describe('changing rules', () => {
  const SITES = {
    'example.com': {
      mode: 'block',
      maxQuantity: 5,
      rules: {
        'script-injection': { mode: 'log' },
        'php-code': { mode: 'off' },
        'upload-type': { message: 'Only photos please.' },
      },
      allow: [{ path: '/hook/*', query: { key: 'secret' } }],
    },
  };

  it('records instead of stopping', async () => {
    expect(await visit(SITES, SCRIPT)).toBe('passed');
    expect(log.warnings).toMatchObject([{ guard: 'would-block', rule: 'script-injection' }]);
  });

  it('switches a rule off, and only that one', async () => {
    expect(await visit(SITES, PHP)).toBe('passed');
    expect(await visit(SITES, PATH)).toBe('path-traversal');
  });

  it('changes a message', async () => {
    const { text } = await send(AJAX, { files: [['f', 'x', 'a.php']], env: { SITES } });
    expect(text).toContain('Only photos please.');
  });

  it('changes a limit', async () => {
    expect(await visit(SITES, '/?add-to-cart=1&quantity=6')).toBe('order-quantity');
    expect(await visit(SITES, '/?add-to-cart=1&quantity=5')).toBe('passed');
  });

  it('never stops an allowed request', async () => {
    const attack = '&s=' + encodeURIComponent('../../x');
    expect(await visit(SITES, '/hook/a?key=secret' + attack)).toBe('passed');
    expect(await visit(SITES, '/hook/a?key=wrong' + attack)).toBe('path-traversal');
  });
});

describe('the SITES variable', () => {
  const host = 'https://www.three.test';

  it('may be text, and changes take effect at once', async () => {
    expect(await visit('{"three.test":{"mode":"block"}}', SCRIPT, { host })).toBe('script-injection');
    expect(await visit('{"three.test":{"mode":"off"}}', SCRIPT, { host })).toBe('passed');
  });

  it('is prepared only once per store', async () => {
    let reads = 0;
    const SITES = {
      get 'three.test'() {
        reads++;
        return {};
      },
    };
    for (let i = 0; i < 3; i++) await visit(SITES, '/?a=1', { host });
    expect(reads).toBe(1);
  });

  it.each([
    ['text that is not JSON', '{"one.test":'],
    ['rule without a match', { 'example.com': { extraRules: [{ name: 'bad' }] } }],
  ])('with a mistake lets requests pass and logs the reason: %s', async (_, SITES) => {
    expect(await visit(SITES, '/', { form: { a: '<script>' }, headers: CUSTOMER })).toBe('passed');
    expect(wordpress.requests).toHaveLength(1);
    expect(log.errors).toMatchObject([{ guard: 'error', host: 'www.example.com', path: '/' }]);
  });

  it('with an unknown name only records, and the log says which name', async () => {
    const rules = { 'order-rat': { mode: 'off' }, 'order-rate': { limitPerMinute: 9 } };
    const settings = { mode: 'blok', maxUploadMb: 5, rules };
    expect(await visit({ 'three.test': settings }, SCRIPT, { host })).toBe('passed');
    expect(log.warnings).toMatchObject([{ guard: 'would-block' }]);
    expect(log.errors).toEqual([
      {
        message: 'guard settings: unknown maxUploadMb, order-rat, mode blok for www.three.test',
        guard: 'settings',
        host: 'www.three.test',
      },
    ]);
  });

  it('with a mistake lets page views pass too', async () => {
    expect(await visit('{"one.test":', '/shop/')).toBe('passed');
    expect(wordpress.requests).toHaveLength(1);
  });
});

describe('a visitor who stops sending', () => {
  it('leaves no half order in the store', async () => {
    const options = { form: 'a=1', headers: { ...CUSTOMER, 'content-length': '500' } };
    await expect(send('/', options)).rejects.toThrow();
    expect(wordpress.requests).toEqual([]);
    expect(log.errors).toMatchObject([{ guard: 'error' }]);
  });
});
