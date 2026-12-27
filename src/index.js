/**
 * WP Edge Guard
 *
 * Stops dangerous requests before they reach WordPress, and abnormal orders before they reach WooCommerce.
 * One Worker protects every site in the account. Settings per site live in the SITES variable.
 *
 * @see docs/configuration.md
 */
import { learnStaff } from './checks/staff.js';
import { inspect } from './engine/inspect.js';
import { findSite } from './engine/site.js';
import './engine/warm-up.js';
import { Visit } from './request/visit.js';
import { deny } from './response/deny.js';
import { addCrawlRules, isRobotsTxt } from './response/robots.js';

export default {
  fetch(request, env, ctx) {
    // If this Worker fails, the request goes straight to the store
    ctx.passThroughOnException();

    const url = new URL(request.url);
    const response = answer(request, url, env);
    // A payment gateway may hang up before the store has answered. Its result must still arrive.
    if (/wc-api/i.test(url.href)) ctx.waitUntil(response.catch(() => {}));
    return response;
  },
};

async function answer(request, url, env) {
  let visit = null;
  let hit = null;
  try {
    const site = findSite(url.hostname, env.SITES);
    if (site.mode === 'off' || site.serverIPs.includes(request.headers.get('cf-connecting-ip'))) return fetch(request);
    visit = new Visit(request, url, site);
    hit = await inspect(visit);
  } catch (error) {
    console.error({ message: 'guard error: ' + error, guard: 'error', host: url.hostname, path: url.pathname });
  }
  if (hit) writeLog(visit, hit);
  if (hit?.block) return deny(visit, hit.rule);

  const response = await fetch(request, visit?.data ? { body: visit.data } : undefined);
  if (!visit) return response;
  if (isRobotsTxt(visit)) return addCrawlRules(response, visit.site);
  await learnStaff(visit, response);
  return response;
}

/** One entry per stopped request. It names the field, never its content, so no personal data ends up in the log. */
function writeLog(visit, { rule, field, block }) {
  const guard = block ? 'blocked' : 'would-block';
  console.warn({
    message: `${guard}: ${rule.name} ${visit.host}`,
    guard,
    rule: rule.name,
    field,
    action: visit.action,
    host: visit.host,
    path: visit.url.pathname,
    method: visit.method,
    country: visit.country,
    asn: visit.asn,
    ray: visit.ray,
  });
}
