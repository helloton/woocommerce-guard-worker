/** Describes a request in the words that rules use, see docs/rules.md */
import { looksLikeAttack } from '../checks/attack.js';
import { ORDERS, PAYMENT_RESULT } from '../config/traffic.js';
import { createMatcher } from '../engine/matcher.js';
import { decode } from './decode.js';
import { FieldList, HeaderList } from './field.js';
import { hasMoreFields } from './form.js';

const orderKinds = Object.entries(ORDERS).map(([kind, match]) => ({ kind, isMatch: createMatcher(match) }));
const isPaymentResult = createMatcher(PAYMENT_RESULT);

/** Most facts are worked out when a rule asks for them, because most rules never do */
export class Visit {
  body = new FieldList();
  files = [];
  /** The bytes of the form, to send on to the store */
  data = null;
  /** 'too-large', 'too-many-fields' or 'form-format' when the form cannot be read */
  problem = null;
  #order;
  #suspicious;

  constructor(request, url, site) {
    this.request = request;
    this.url = url;
    this.site = site;
    this.host = site.host;
    this.method = request.method;
    this.path = decode(url.pathname);
    this.header = new HeaderList(request.headers);
    if (hasMoreFields(url.search, site.maxFields)) this.problem = 'too-many-fields';
    this.query = new FieldList(url.search && !this.problem ? url.searchParams : []);
  }

  get country() {
    return this.request.cf?.country;
  }

  get asn() {
    return this.request.cf?.asn;
  }

  get ip() {
    return this.#readHeader('cf-connecting-ip');
  }

  get agent() {
    return this.#readHeader('user-agent');
  }

  get referer() {
    return this.#readHeader('referer');
  }

  get origin() {
    return this.#readHeader('origin');
  }

  get cookie() {
    return this.#readHeader('cookie');
  }

  /** The ID of this request in every Cloudflare log */
  get ray() {
    return this.#readHeader('cf-ray');
  }

  /** Kind of the body, cut the way PHP does */
  get type() {
    return this.#readHeader('content-type').split(/[;, ]/)[0].toLowerCase();
  }

  /** Size of the body in bytes. An unknown size counts as large. */
  get size() {
    const length = this.#readHeader('content-length');
    if (length !== '') return Number(length);
    return this.request.body ? Infinity : 0;
  }

  get deepNames() {
    return this.query.hasDeepNames || this.body.hasDeepNames;
  }

  /** The name of a background request, for the log */
  get action() {
    const fields = [this.query, this.body].flatMap((list) => [...list.named('action'), ...list.named('wc-ajax')]);
    return fields.find(({ value }) => /^[\w-]{1,80}$/.test(value))?.value;
  }

  /** The request comes from a page of the same store */
  get sameSite() {
    const { url, origin, referer } = this;
    const source = origin && origin !== 'null' ? origin : referer;
    return URL.canParse(source) && withoutWww(new URL(source).hostname) === withoutWww(url.hostname);
  }

  /** The request brings the result of a payment from a gateway */
  get paymentResult() {
    return isPaymentResult(this);
  }

  /** The kind of order that the request places, or '' */
  get order() {
    return (this.#order ??= orderKinds.find(({ isMatch }) => isMatch(this))?.kind ?? '');
  }

  /** Somewhere in the request is attack text. Only then do the rules look at each field. */
  get suspicious() {
    return (this.#suspicious ??= looksLikeAttack(this));
  }

  #readHeader(name) {
    return this.request.headers.get(name) ?? '';
  }
}

function withoutWww(host) {
  return host.replace(/^www\./, '');
}
