/** Finds out whether a visitor is a member of staff. The name of a login cookie can be faked, so only WordPress knows. */
import { listTexts } from '../request/decode.js';
import { isAttack } from './attack.js';
import { isOverLimit } from './rate-limit.js';

const REMEMBER = 3600; // seconds
const QUESTIONS = { name: 'staff-question', limitPerMinute: 30 }; // each one is a page view for WordPress

/** Pages that open only for staff. WordPress asks everyone else for a login, and WooCommerce sends customers away. */
const STAFF_PAGE =
  /^\/wp-admin\/((index|admin|edit|post|post-new|profile|upload|users|plugins|themes|nav-menus|widgets)\.php)?$/;

/** A request of staff. A link from outside does not count, because it can carry an attack that uses their login. */
export async function isStaff(visit) {
  return isFromStore(visit.request) && hasStaffLogin(visit);
}

/** The login belongs to staff. The answer is kept for this visit, and a yes is remembered for an hour. */
export function hasStaffLogin(visit) {
  visit.staffLogin ??= checkLogin(visit);
  return visit.staffLogin;
}

/**
 * Where a visitor goes who may not open a page of wp-admin. Without a login, WordPress leads to the same place.
 * With one, WordPress decides on its start page: customers see their account, and staff can log in again.
 */
export function findLoginPage({ url, cookie }) {
  const page = findLogin(cookie) ? '/wp-admin/' : '/wp-login.php?redirect_to=' + encodeURIComponent(url.href);
  return url.origin + page;
}

/**
 * An open page of wp-admin is an answer too. Such a page often starts many background requests at once, and without this
 * each of them would have to ask WordPress.
 */
export async function learnStaff({ url, cookie }, { status }) {
  if (status !== 200 || !STAFF_PAGE.test(url.pathname)) return;
  const login = findLogin(cookie);
  if (login) await remember(await createKey(url, login));
}

async function checkLogin(visit) {
  const { url, site, cookie, country, agent } = visit;
  const login = findLogin(cookie);
  if (!login || !site.staffCountries.includes(country)) return false;

  const key = await createKey(url, login);
  const cache = await openCache();
  if (await cache.match(key)) return true;

  // The question carries these headers on to WordPress, so an attack in them must not be asked
  const headers = { cookie, 'user-agent': agent };
  if (Object.values(headers).some((value) => listTexts(value).some(isAttack))) return false;
  if (await isOverLimit(visit, QUESTIONS)) return false;
  if (!(await isKnownToWordPress(url.origin, cookie, headers))) return false;
  await remember(key);
  return true;
}

function findLogin(cookie) {
  return /wordpress_logged_in_[^=;]*=[^;]+/.exec(cookie)?.[0];
}

/** Old browsers do not say where a request comes from */
function isFromStore(request) {
  return ['same-origin', null].includes(request.headers.get('sec-fetch-site'));
}

async function isKnownToWordPress(origin, cookie, headers) {
  // Only staff can open their profile in wp-admin. Customers are redirected.
  const hasAdminCookie = /wordpress_(sec_)?[0-9a-f]{32}=/.test(cookie);
  if (hasAdminCookie) {
    const profile = await fetch(origin + '/wp-admin/profile.php', { headers, redirect: 'manual' });
    await profile.body?.cancel();
    return profile.status === 200;
  }
  // Browsers send the admin cookie only to /wp-admin/. On store pages, for example with Avada Live, staff see the admin bar.
  const page = await fetch(origin + '/?woocommerce-guard=staff', { headers, redirect: 'manual' });
  return (await page.text()).includes('id="wpadminbar"');
}

function openCache() {
  return caches.open('woocommerce-guard');
}

async function remember(key) {
  const cache = await openCache();
  await cache.put(key, new Response('yes', { headers: { 'cache-control': 'max-age=' + REMEMBER } }));
}

/** The login itself is never stored, only its fingerprint */
async function createKey({ origin }, login) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(login));
  const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return origin + '/staff/' + fingerprint;
}
