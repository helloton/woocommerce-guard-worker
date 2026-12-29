/**
 * The reply for a visitor whose request was stopped.
 * It shows a reference to look up in the log, but not the rule, which would help an attacker.
 */
import { MESSAGES } from '../config/messages.js';

export async function deny(visit, rule) {
  const { request, url } = visit;
  const headers = { 'cache-control': 'no-store' };
  if (rule.redirect) {
    return new Response(null, { status: rule.status || 302, headers: { ...headers, location: rule.redirect(visit) } });
  }

  const status = rule.status || (rule.limitPerMinute ? 429 : 403);
  if (status === 429) headers['retry-after'] = '60';
  const message = messageFor(rule, visit);
  const reference = 'Ref: ' + /^\w*/.exec(visit.ray)[0];
  const notice = `<ul class="woocommerce-error" role="alert"><li>${message}<br>${reference}</li></ul>`;

  // The checkout page expects status 200 and shows this text above the form
  if (url.searchParams.get('wc-ajax') === 'checkout') {
    return Response.json({ result: 'failure', messages: notice, refresh: false, reload: false }, { headers });
  }
  if (url.searchParams.has('wc-ajax') || /admin-ajax\.php|\/wp-json\//.test(url.pathname)) {
    return Response.json({ success: false, data: `${message} (${reference})` }, { status, headers });
  }
  // The cart saves a new quantity in the background and hides every error, so it gets its page again with this text on top.
  // The part after "?" is left out, because it can hold the same quantity.
  if (rule.name === 'order-quantity' && request.headers.get('x-requested-with') === 'XMLHttpRequest') {
    const page = await fetch(url.origin + url.pathname, {
      headers: { cookie: visit.cookie, 'user-agent': visit.agent },
    });
    return html(`<div>${notice}</div>` + (await page.text()), 200, headers);
  }
  return html(renderPage(message, reference, url.hostname), status, headers);
}

function html(text, status, headers) {
  return new Response(text, { status, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });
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
