/**
 * WooCommerce Guard
 *
 * Stops dangerous requests and abnormal orders before they reach WooCommerce.
 * One Worker protects every store in the account. Settings per store live in the SITES variable.
 *
 * @see docs/configuration.md
 */
import { inspect } from './engine/inspect.js';
import { findSite } from './engine/site.js';
import { describeVisit } from './request/visit.js';
import { deny } from './response/deny.js';

export default {
  async fetch(request, env, ctx) {
    // If this Worker fails, the request goes straight to the store
    ctx.passThroughOnException();

    // A normal page view carries no data, so it passes at once and uses almost no CPU
    if (isPlainPageView(request)) return fetch(request);

    const url = new URL(request.url);
    const visit = { data: null };
    const forward = () => fetch(request, visit.data ? { body: visit.data } : undefined);

    let hit = null;
    try {
      const site = findSite(url.hostname, env.SITES);
      if (site.mode === 'off' || site.serverIPs.includes(request.headers.get('cf-connecting-ip'))) return forward();
      Object.assign(visit, describeVisit(request, url, site));
      hit = await inspect(visit);
    } catch (error) {
      console.error({ message: 'guard error: ' + error, guard: 'error', host: url.hostname, path: url.pathname });
    }
    if (!hit) return forward();

    writeLog(visit, hit);
    return hit.block ? deny(visit, hit.rule) : forward();
  },
};

/** Letters of an address may be encoded to hide it. Letters outside ASCII, such as Thai, are always encoded. */
function isPlainPageView({ method, url }) {
  return (method === 'GET' || method === 'HEAD') && !/\?|\/wp-json\/|%[2-7]/.test(url);
}

/** One entry per stopped request. It names the field, never its content, so no personal data ends up in the log. */
function writeLog(visit, { rule, field, block }) {
  const guard = block ? 'blocked' : 'would-block';
  console.warn({
    message: guard + ': ' + rule.name + ' ' + visit.host,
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
