/** Finds attack text. Each pattern exists only once, because compiling it costs more CPU than many searches. */
import { ATTACK_TEXT } from '../config/attack-text.js';
import { createTester } from '../engine/matcher.js';
import { joinTexts } from '../request/decode.js';

export const ATTACKS = Object.entries(ATTACK_TEXT).map(([name, patterns]) => ({
  name,
  isMatch: createTester(patterns),
}));

export function isAttack(text) {
  return ATTACKS.some(({ isMatch }) => isMatch(text));
}

/** A login and the name of a site, which no plugin puts into a page or the database */
export const HARMLESS_HEADERS = ['authorization', 'origin'];

/** Values of headers without attack text. A browser sends most of them again with each request. */
const clean = new Set();
const MOST_CLEAN = 1000;

/** Searches everything in a request at once. A match can also reach from one value into the next, so it is only a hint. */
export function looksLikeAttack({ path, query, body, files, request }) {
  const headers = [];
  for (const [name, value] of request.headers) {
    if (!clean.has(value) && !HARMLESS_HEADERS.includes(name)) headers.push(value);
  }
  const fields = [...query.all, ...body.all, ...files].map(({ value }) => value);
  if (isAttack(joinTexts([path, ...fields, ...headers]))) return true;

  if (clean.size > MOST_CLEAN) clean.clear();
  for (const value of headers) clean.add(value);
  return false;
}
