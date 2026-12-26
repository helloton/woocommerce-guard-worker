/** Asks WordPress whether a visitor is a member of staff, because the name of a cookie can be faked */
import { listTexts } from '../request/field.js';
import { isAttack } from './attack.js';

/** The answer is kept for this visit, and a yes is remembered for 10 minutes */
export function isStaff(visit) {
  visit.staff ??= checkStaff(visit);
  return visit.staff;
}

async function checkStaff({ request, url, site, cookie, country, agent }) {
  const login = /wordpress_logged_in_[^=;]*=[^;]+/.exec(cookie);
  if (!login || !site.staffCountries.includes(country) || !isFromStore(request)) return false;

  const key = url.origin + '/staff/' + (await fingerprint(login[0]));
  const cache = await caches.open('woocommerce-guard');
  if (await cache.match(key)) return true;

  // The question carries these headers on to WordPress, so an attack in them must not be asked
  const headers = { cookie, 'user-agent': agent };
  if (Object.values(headers).some((value) => listTexts(value).some(isAttack))) return false;
  if (!(await isKnownToWordPress(url.origin, cookie, headers))) return false;
  await cache.put(key, new Response('yes', { headers: { 'cache-control': 'max-age=600' } }));
  return true;
}

/** A link from outside can carry an attack that uses the login of staff. Old browsers do not say where a link is. */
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

/** The login itself is never stored */
async function fingerprint(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
