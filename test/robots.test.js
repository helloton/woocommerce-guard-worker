/** Lines for crawlers that the Worker adds to robots.txt */
import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../src/config/defaults.js';
import { SITES, log, send, wordpress } from './support/store.js';

const LINES = DEFAULTS.crawlRules.join('\n');
const FROM_WORDPRESS = 'User-agent: *\nDisallow: /wp-admin/\n\nSitemap: https://www.example.com/sitemap.xml\n';

/** What a crawler gets when the store answers with this text */
async function robots(
  text,
  { path = '/robots.txt', status = 200, type = 'text/plain; charset=utf-8', ...options } = {},
) {
  wordpress.answers[path] = () => new Response(text, { status, headers: { 'content-type': type, etag: '"1"' } });
  return send(path, options);
}

/** A small reader that works like the ones of search engines: * is any text, and every Disallow counts */
function mayOpen(text, address) {
  const group = text.split(/\n(?=user-agent:)/i).filter((part) => /^user-agent: \*/i.test(part));
  const patterns = group.flatMap((part) => [...part.matchAll(/^disallow: (.+)$/gim)].map((match) => match[1]));
  return !patterns.some((pattern) => {
    const regex = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
    return new RegExp('^' + regex).test(address);
  });
}

describe('robots.txt', () => {
  it('gets the lines in the group for all crawlers and keeps the rest', async () => {
    const { text, status, headers } = await robots(FROM_WORDPRESS);
    expect(text).toBe(FROM_WORDPRESS.replace('User-agent: *', 'User-agent: *\n' + LINES));
    expect(status).toBe(200);
    expect(headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(headers.get('etag')).toBe(null); // it belongs to the text without the lines
    expect(log.errors).toEqual([]);
  });

  it('changes only the first of several such groups, also with other spaces and line ends', async () => {
    const other = 'User-agent: BadBot\r\nDisallow: /\r\n\r\n';
    const { text } = await robots(other + 'user-agent:  *  \r\nAllow: /a\r\n\r\nUser-Agent: *\r\nAllow: /b');
    expect(text).toBe(other + `user-agent:  *  \n${LINES}\r\nAllow: /a\r\n\r\nUser-Agent: *\r\nAllow: /b`);
  });

  it('may start with a blank, which some plugins leave there by mistake', async () => {
    const { text } = await robots(' User-agent: *\nDisallow: /a\n\nUser-agent: *\nDisallow: /b');
    expect(text).toBe(` User-agent: *\n${LINES}\nDisallow: /a\n\nUser-agent: *\nDisallow: /b`);
  });

  it('gets a group for all crawlers when there is none', async () => {
    const { text } = await robots('Sitemap: https://www.example.com/sitemap.xml');
    expect(text).toBe(`User-agent: *\n${LINES}\n\nSitemap: https://www.example.com/sitemap.xml`);
  });

  it.each([
    ['/shop/?orderby=price', false],
    ['/shop/page/2/?product_orderby=name&product_order=asc', false],
    ['/product-category/sale?yith_wcan=1&product_cat=sale&query_type_color=or&filter_color=black', false],
    ['/product/bag/?a=1&add-to-cart=12', false],
    ['/shop/?min_price=100&max_price=900', false],
    ['/wp-admin/edit.php', false],
    ['/', true],
    ['/shop/', true],
    ['/shop/page/2/', true],
    ['/product/filter_bag/', true],
    ['/product/bag/?attribute_pa_color=black', true],
    ['/product/bag/?utm_source=line&fbclid=x', true],
    ['/?s=bag&post_type=product', true],
  ])('for %s means: open it? %s', async (address, isOpen) => {
    const { text } = await robots(FROM_WORDPRESS);
    expect(mayOpen(text, address)).toBe(isOpen);
  });

  it('can have other lines, or none, for a store', async () => {
    const withLines = (crawlRules) => ({ env: { SITES: { 'example.com': { ...SITES['example.com'], crawlRules } } } });
    expect((await robots('User-agent: *\n', withLines(['Crawl-delay: 5']))).text).toBe(
      'User-agent: *\nCrawl-delay: 5\n',
    );
    expect((await robots(FROM_WORDPRESS, withLines([]))).text).toBe(FROM_WORDPRESS);
  });

  it.each([
    ['the store only records', { env: { SITES: { 'example.com': { mode: 'log' } } } }],
    ['the store is switched off', { env: { SITES: { 'example.com': { mode: 'off' } } } }],
    ['the settings cannot be read', { env: { SITES: '{' } }],
    ['the store has no robots.txt', { status: 404 }],
    ['the answer is a page', { type: 'text/html' }],
    ['the answer has no type', { type: '' }],
    ['it is another file', { path: '/ads.txt' }],
    ['it is in another folder', { path: '/blog/robots.txt' }],
    ['it is not a page view', { form: { a: '1' } }],
  ])('stays as it is when %s', async (_, options) => {
    expect((await robots(FROM_WORDPRESS, options)).text).toBe(FROM_WORDPRESS);
  });
});
