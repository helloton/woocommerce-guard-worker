/**
 * Checks a sample visit when the Worker starts, so that all patterns are compiled before the first visitor comes.
 * The start of a Worker may take 1 second, but a request on the Free plan only 10 ms.
 */
import { parseText } from '../request/text.js';
import { describeVisit } from '../request/visit.js';
import { inspect } from './inspect.js';
import { findSite } from './site.js';

const ROUNDS = 3; // the engine makes fast code for a pattern when it is used again
const FORM = 'application/x-www-form-urlencoded';
const HEADERS = {
  'content-type': FORM,
  cookie: 'a=1%7C2; b=https://store.example/?c=(d)',
  'user-agent': 'Mozilla/5.0 (Phone; OS 1) "Browser"',
};

const form = new TextEncoder().encode('name=Ann+(Bangkok)&note=2+bags%2C+%22black%22&list%5B1%5D=a');

for (let round = 0; round < ROUNDS; round++) {
  const url = new URL('https://store.example/shop/?a=1');
  const visit = describeVisit(new Request(url, { headers: HEADERS }), url, findSite(url.hostname));
  await inspect(Object.assign(visit, parseText(form, FORM, visit.site)));
}
