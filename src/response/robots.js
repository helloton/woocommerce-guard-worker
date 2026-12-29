/** Adds lines for crawlers to robots.txt */
import { CRAWL_RULES, LAST_GROUPS, SHOP_CRAWL_RULES } from '../config/crawlers.js';

const ALL_CRAWLERS = /^[ \t]*user-agent:[ \t]*\*[ \t]*$/im;

export function isRobotsTxt({ site, method, url }) {
  return site?.mode === 'block' && method === 'GET' && url.pathname === '/robots.txt';
}

export async function addCrawlRules(response, { shop, crawlRules }) {
  const type = response.headers.get('content-type') || '';
  if (response.status !== 200 || !type.startsWith('text/plain') || crawlRules === null) return response;

  const text = await response.text();
  const lines = [...CRAWL_RULES, ...(shop ? SHOP_CRAWL_RULES : []), ...crawlRules].join('\n');
  // Some crawlers read only the first group for all crawlers, so the lines go there
  const result = ALL_CRAWLERS.test(text)
    ? text.replace(ALL_CRAWLERS, (group) => group + '\n' + lines)
    : `User-agent: *\n${lines}\n\n${text}`;
  return new Response(result.trimEnd() + '\n\n' + LAST_GROUPS, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
