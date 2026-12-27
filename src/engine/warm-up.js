/**
 * Checks sample visits when the Worker starts, so that everything is compiled before the first visitor comes.
 * The start of a Worker may take 1 second, but a request on the Free plan only 10 ms.
 */
import { learnStaff } from '../checks/staff.js';
import { parseForm } from '../request/form.js';
import { Visit } from '../request/visit.js';
import { isRobotsTxt } from '../response/robots.js';
import { inspect } from './inspect.js';
import { findSite } from './site.js';

const ROUNDS = 20; // the engine makes fast code only for what it has used many times
const FORM = 'application/x-www-form-urlencoded';

/** A page, a background request and an order. Patterns are compiled again for text that is not Latin, so some is in Thai. */
const SAMPLES = [
  ['GET', '/shop/?a=1', ''],
  ['GET', '/shop/%E0%B8%81/?a=%E0%B8%81', ''],
  [
    'POST',
    '/wp-admin/admin-ajax.php',
    'action=heartbeat&data%5Buser_role%5D=guest&note=b%26c%2520d&list%5B%5D=%E0%B8%81',
  ],
  ['POST', '/?wc-ajax=checkout', 'billing_first_name=%E0%B8%81&billing_city=Bangkok&_wpnonce=1&note=a%0Ab'],
];

for (let round = 0; round < ROUNDS; round++) {
  const settings = { 'store.example': { mode: 'block', rules: { 'too-large': { mode: 'block' } } } };
  for (const [method, path, form] of SAMPLES) {
    const url = new URL('https://store.example' + path);
    const headers = {
      'content-type': FORM,
      cookie: `wp_woocommerce_session_=1%7C2; b=https://store.example/?c=(d)${round}`,
      referer: 'https://store.example/',
      'user-agent': 'Mozilla/5.0 (Phone; OS 1) "Browser"',
    };
    const visit = new Visit(new Request(url, { method, headers }), url, findSite(url.hostname, settings));
    await inspect(Object.assign(visit, parseForm(new TextEncoder().encode(form), FORM, visit.site)));
    isRobotsTxt(visit);
    await learnStaff(visit, { status: 200 });
  }
}
