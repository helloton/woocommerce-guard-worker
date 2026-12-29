/** Lines for crawlers that the Worker adds to robots.txt */
import { describe, expect, it } from 'vitest';
import { CRAWL_RULES, LAST_GROUPS, SHOP_CRAWL_RULES } from '../src/config/crawlers.js';
import { SITES, log, send, wordpress } from './support/store.js';

const LINES = [...CRAWL_RULES, ...SHOP_CRAWL_RULES].join('\n');
const FROM_WORDPRESS =
  'User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\n\nSitemap: https://www.example.com/sitemap.xml\n';

/** What a crawler gets when the store answers with this text */
async function robots(
  text,
  { path = '/robots.txt', status = 200, type = 'text/plain; charset=utf-8', ...options } = {},
) {
  wordpress.answers[path] = () => new Response(text, { status, headers: { 'content-type': type, etag: '"1"' } });
  return send(path, options);
}

/** The same store with other settings */
function withSettings(settings) {
  return { env: { SITES: { 'example.com': { ...SITES['example.com'], ...settings } } } };
}

/**
 * A small reader that works like the ones of search engines (RFC 9309): a crawler follows the groups with its own name,
 * or else the ones for *. The longest pattern decides, and Allow wins when two are equally long.
 */
function mayOpen(text, address, crawler = '*') {
  const groups = text.split(/\n(?=user-agent:)/i).map((group) => ({
    name: /^\s*user-agent:\s*(\S+)/i.exec(group)[1].toLowerCase(),
    rules: Array.from(group.matchAll(/^(allow|disallow): (.+)$/gim), ([, kind, pattern]) => ({ kind, pattern })),
  }));
  const own = groups.filter(({ name }) => name === crawler.toLowerCase());
  const rules = (own.length > 0 ? own : groups.filter(({ name }) => name === '*')).flatMap((group) => group.rules);
  const matching = rules.filter(({ pattern }) => {
    const regex = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
    return new RegExp('^' + regex).test(address);
  });
  const longest = Math.max(...matching.map(({ pattern }) => pattern.length));
  const deciding = matching.filter(({ pattern }) => pattern.length === longest);
  return deciding.length === 0 || deciding.some(({ kind }) => /^allow$/i.test(kind));
}

describe('robots.txt', () => {
  it('gets lines in the group for all crawlers and groups at the end, and keeps the rest', async () => {
    const { text, status, headers } = await robots(FROM_WORDPRESS);
    expect(text).toBe(FROM_WORDPRESS.replace('User-agent: *', 'User-agent: *\n' + LINES) + '\n' + LAST_GROUPS);
    expect(status).toBe(200);
    expect(headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(headers.get('etag')).toBe(null); // it belongs to the text without the lines
    expect(log.errors).toEqual([]);
  });

  it('changes only the first of several such groups, also with other spaces and line ends', async () => {
    const other = 'User-agent: BadBot\r\nDisallow: /\r\n\r\n';
    const { text } = await robots(other + 'user-agent:  *  \r\nAllow: /a\r\n\r\nUser-Agent: *\r\nAllow: /b');
    expect(text).toBe(
      `${other}user-agent:  *  \n${LINES}\r\nAllow: /a\r\n\r\nUser-Agent: *\r\nAllow: /b\n\n${LAST_GROUPS}`,
    );
  });

  it('may start with a blank, which some plugins leave there by mistake', async () => {
    const { text } = await robots(' User-agent: *\nDisallow: /a\n\nUser-agent: *\nDisallow: /b');
    expect(text).toBe(` User-agent: *\n${LINES}\nDisallow: /a\n\nUser-agent: *\nDisallow: /b\n\n${LAST_GROUPS}`);
  });

  it('gets a group for all crawlers when there is none', async () => {
    const { text } = await robots('Sitemap: https://www.example.com/sitemap.xml');
    expect(text).toBe(`User-agent: *\n${LINES}\n\nSitemap: https://www.example.com/sitemap.xml\n\n${LAST_GROUPS}`);
  });

  it.each([
    ['the store only records', { env: { SITES: { 'example.com': { mode: 'log' } } } }],
    ['the store is switched off', { env: { SITES: { 'example.com': { mode: 'off' } } } }],
    ['the store wants no lines', withSettings({ crawlRules: null })],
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

describe('a crawler that follows robots.txt', () => {
  it.each([
    ['sort order', '/shop/?orderby=price'],
    ['sort order of Avada', '/shop/page/2/?product_orderby=name&product_order=asc'],
    ['filter', '/product-category/sale?yith_wcan=1&product_cat=sale&query_type_color=or&filter_color=black'],
    ['price range', '/shop/?min_price=100&max_price=900'],
    ['link into the cart', '/product/bag/?a=1&add-to-cart=12'],
    ['number in the cart', '/?wc-ajax=get_refreshed_fragments'],
    ['the same on another page', '/shop/?a=1&wc-ajax=get_refreshed_fragments'],
    ['wp-admin', '/wp-admin/edit.php'],
    ['REST API, which is closed for visitors', '/wp-json/oembed/1.0/embed?url=x'],
    ['feed of a product', '/product/bag/feed/'],
    ['check of Cloudflare', '/cdn-cgi/challenge-platform/scripts/jsd/main.js'],
  ])('leaves out what shows nothing new: %s', async (_, address) => {
    const { text } = await robots(FROM_WORDPRESS);
    expect(mayOpen(text, address)).toBe(false);
  });

  it.each([
    ['home', '/'],
    ['shop', '/shop/'],
    ['second page', '/shop/page/2/'],
    ['product with an unusual name', '/product/filter_bag/'],
    ['product in a color', '/product/bag/?attribute_pa_color=black'],
    ['link of an ad', '/product/bag/?utm_source=line&fbclid=x'],
    ['search', '/?s=bag&post_type=product'],
    ['picture', '/wp-content/uploads/bag.jpg'],
    ['pictures of a color, which the page loads', '/?wc-ajax=yith_wccl_variation_gallery'],
    ['data that a page loads', '/wp-admin/admin-ajax.php'],
    ['scripts that Cloudflare starts later', '/cdn-cgi/scripts/7d0fa10a/cloudflare-static/rocket-loader.min.js'],
    ['news of the site', '/feed/'],
  ])('opens everything else: %s', async (_, address) => {
    const { text } = await robots(FROM_WORDPRESS);
    expect(mayOpen(text, address)).toBe(true);
  });

  it('may show the texts in answers but not train with them', async () => {
    const { text } = await robots(FROM_WORDPRESS);
    expect(text).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=no\n');
    expect(mayOpen(text, '/product/bag/', '__usage_ai-training')).toBe(false);
    // Without its own group, Google would read the one above as a no to answers of Gemini too
    expect(text).toContain('User-agent: Google-Extended\n');
    expect(mayOpen(text, '/product/bag/', 'Google-Extended')).toBe(true);
  });
});

describe('the lines of one site', () => {
  it('come after the ones for every site', async () => {
    const crawlRules = ['Disallow: /old/', 'Sitemap: https://www.example.com/products.xml'];
    const { text } = await robots('User-agent: *\n', withSettings({ crawlRules }));
    expect(text).toBe(`User-agent: *\n${LINES}\n${crawlRules.join('\n')}\n\n${LAST_GROUPS}`);
  });

  it('can close what WordPress opens, with a longer pattern', async () => {
    const crawlRules = ['Disallow: /wp-admin/admin-ajax.php*'];
    const { text } = await robots(FROM_WORDPRESS, withSettings({ crawlRules }));
    expect(mayOpen(text, '/wp-admin/admin-ajax.php')).toBe(false);
  });

  it('say nothing about filters and carts when it is no shop', async () => {
    const { text } = await robots(FROM_WORDPRESS, withSettings({ shop: false }));
    expect(mayOpen(text, '/news/?orderby=date&filter_year=2026')).toBe(true);
    expect(mayOpen(text, '/news/a/feed/')).toBe(false);
  });
});
