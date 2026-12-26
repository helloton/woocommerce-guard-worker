/**
 * Adds lines to robots.txt.
 * The filters and sort orders of a shop make endless addresses with the same products, and crawlers open all of them.
 * Each visit costs a request of the daily quota and work for the web server.
 */
const ALL_CRAWLERS = /^[ \t]*user-agent:[ \t]*\*[ \t]*$/im;

export function isRobotsTxt({ site, method, url }) {
  return site?.mode === 'block' && method === 'GET' && url.pathname === '/robots.txt';
}

export async function addCrawlRules(response, { crawlRules }) {
  const type = response.headers.get('content-type') || '';
  if (response.status !== 200 || !type.startsWith('text/plain') || crawlRules.length === 0) return response;

  const text = await response.text();
  const lines = crawlRules.join('\n');
  // Some crawlers read only the first group for all crawlers, so the lines go there
  const result = ALL_CRAWLERS.test(text)
    ? text.replace(ALL_CRAWLERS, (group) => group + '\n' + lines)
    : `User-agent: *\n${lines}\n\n${text}`;
  return new Response(result, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
