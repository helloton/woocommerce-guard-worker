/**
 * The reply for a visitor whose request was stopped.
 * It shows a reference to look up in the log, but not the rule, which would help an attacker.
 */
import { MESSAGES } from '../config/messages.js';

export function deny(visit, rule) {
  const { url } = visit;
  const message = messageFor(rule, visit);
  const reference = 'Ref: ' + /^\w*/.exec(visit.ray)[0];
  const status = rule.status || (rule.limitPerMinute ? 429 : 403);
  const headers = { 'cache-control': 'no-store' };
  if (status === 429) headers['retry-after'] = '60';

  // The checkout page expects status 200 and shows this text above the form
  if (url.searchParams.get('wc-ajax') === 'checkout') {
    const messages = `<ul class="woocommerce-error" role="alert"><li>${message}<br>${reference}</li></ul>`;
    return Response.json({ result: 'failure', messages, refresh: false, reload: false }, { headers });
  }
  if (url.searchParams.has('wc-ajax') || /admin-ajax\.php|\/wp-json\//.test(url.pathname)) {
    return Response.json({ success: false, data: `${message} (${reference})` }, { status, headers });
  }
  return new Response(renderPage(message, reference, url.hostname), {
    status,
    headers: { ...headers, 'content-type': 'text/html; charset=utf-8' },
  });
}

function messageFor(rule, visit) {
  if (typeof rule.message === 'function') return rule.message(visit);
  if (rule.message) return rule.message;
  if (rule.limitPerMinute) return MESSAGES.limit;
  return rule.name.startsWith('order-') ? MESSAGES.order : MESSAGES.other;
}

function renderPage(message, reference, host) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Request stopped</title>
<style>
  body { font: 16px/1.6 system-ui, sans-serif; max-width: 34rem; margin: 15vh auto; padding: 0 1.25rem; color: #222; }
  h1 { font-size: 1.35rem; }
  p.reference { color: #666; }
</style>
<h1>${message}</h1>
<p class="reference">${reference}</p>
<p><a href="/">${host}</a></p>
</html>
`;
}
