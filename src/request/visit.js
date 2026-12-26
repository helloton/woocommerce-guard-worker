/** Describes a request in the words that rules use, see docs/rules.md */
import { ORDERS, PAYMENT_RESULT } from '../config/traffic.js';
import { createMatcher } from '../engine/matcher.js';
import { createField, decode, listFields } from './field.js';

const orderKinds = Object.entries(ORDERS).map(([kind, match]) => ({ kind, isMatch: createMatcher(match) }));
const isPaymentResult = createMatcher(PAYMENT_RESULT);

/** Facts that are known before the form is read */
export function describeVisit(request, url, site) {
  const header = (name) => request.headers.get(name) || '';
  const isLongQuery = url.search.split('&', site.maxFields + 1).length > site.maxFields;
  return {
    request,
    url,
    site,
    host: site.host,
    path: decode(url.pathname),
    method: request.method,
    country: request.cf?.country,
    asn: request.cf?.asn,
    ip: header('cf-connecting-ip'),
    agent: header('user-agent'),
    referer: header('referer'),
    origin: header('origin'),
    cookie: header('cookie'),
    ray: header('cf-ray'), // the ID of this request in every Cloudflare log
    type: header('content-type').split(/[;, ]/)[0].toLowerCase(), // cut the way PHP does
    size: bodySize(request),
    header: Array.from(request.headers, ([name, value]) => createField(name, value)),
    query: isLongQuery ? [] : listFields(url.searchParams),
    body: [],
    files: [],
    problem: isLongQuery ? 'too-many-fields' : null,
  };
}

/** Facts that depend on the form */
export function addFormFacts(visit) {
  visit.field = [...visit.query, ...visit.body];
  visit.action = visit.field.find(isActionName)?.value;
  visit.sameSite = isSameSite(visit);
  visit.paymentResult = isPaymentResult(visit);
  visit.order = orderKinds.find(({ isMatch }) => isMatch(visit))?.kind;
}

/** Size of the body in bytes. An unknown size counts as large. */
function bodySize(request) {
  const length = request.headers.get('content-length');
  if (length !== null) return Number(length);
  return request.body ? Infinity : 0;
}

function isActionName({ name, value }) {
  return (name === 'action' || name === 'wc-ajax') && /^[\w-]{1,80}$/.test(value);
}

/** The request comes from a page of the same store */
function isSameSite({ url, origin, referer }) {
  const source = origin && origin !== 'null' ? origin : referer;
  return URL.canParse(source) && withoutWww(new URL(source).hostname) === withoutWww(url.hostname);
}

function withoutWww(host) {
  return host.replace(/^www\./, '');
}
