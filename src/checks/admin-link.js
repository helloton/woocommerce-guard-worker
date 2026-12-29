/**
 * A link on another website or in a mail may open a page of wp-admin for staff, but it must not do anything there.
 * The browser sends the login of staff with it, and some plugins obey the address without asking for the secret code
 * of WordPress. In Avada, such a link can install a plugin: CVE-2022-41996.
 */
import { BACKGROUND, LOGIN_PAGE, PAGE_FIELDS, STAFF_FILES } from '../config/traffic.js';
import { createTester } from '../engine/matcher.js';
import { decode } from '../request/decode.js';
import { Field } from '../request/field.js';

const isBackground = createTester(BACKGROUND);
const TARGET = 'redirect_to';
const BREAKS_OUT = /[<>"'`]/; // could end the place in the page where a plugin shows it, and start a script

/** The address says more than which page to show */
export function hasCommand(visit) {
  const { fields, kept } = readAddress(visit.url);
  const command = fields.find((field) => !kept.includes(field));
  if (!command) return false;
  visit.found = command.base;
  return true;
}

/** The same page without the command */
export function withoutCommand({ url }) {
  const { kept } = readAddress(url);
  const query = new URLSearchParams(kept.map(({ name, value }) => [name, value]));
  return url.origin + url.pathname + (kept.length > 0 ? '?' + query : '');
}

/** All fields of an address, and the ones that may stay */
function readAddress(url) {
  const path = decode(url.pathname);
  const fields = Array.from(url.searchParams, ([name, value]) => new Field(name, value));
  const plain = fields.filter(({ name, value }) => !BREAKS_OUT.test(decode(name + value)));
  const kept = LOGIN_PAGE.test(path)
    ? plain.map((field) => cleanTarget(field, url))
    : plain.filter((field) => isHarmless(field, path));
  return { fields, kept };
}

function isHarmless({ name, base, value }, path) {
  if (!/^[\w-]+(\[[\w-]*\])*$/.test(name)) return false;
  if (/customize-store/i.test(value)) return false; // this page of WooCommerce obeys the site that opens it: CVE-2025-5062
  if (base.toLowerCase() !== 'action') return PAGE_FIELDS.has(base.toLowerCase());
  // WordPress asks again before it does something with a comment, because its mails contain such links
  return value === 'edit' || /\/comment\.php$/i.test(path);
}

/** After a login, WordPress goes on to this address as if staff had clicked it in wp-admin */
function cleanTarget(field, { origin, host }) {
  if (field.base.toLowerCase() !== TARGET || !URL.canParse(field.value, origin)) return field;
  const url = new URL(field.value, origin);
  if (url.host !== host) return field; // WordPress stays on the site
  url.protocol = 'https:';
  const path = decode(url.pathname).replace(/[^\w./-]/g, ''); // WordPress also removes unusual characters
  if (isBackground(path)) return new Field(TARGET, origin + '/wp-admin/');
  if (!STAFF_FILES.test(path) && !LOGIN_PAGE.test(path)) return field;
  const visit = { url };
  return hasCommand(visit) ? new Field(TARGET, withoutCommand(visit)) : field;
}
