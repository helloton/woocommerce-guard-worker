/** Counts matches of a rule per IP and minute in the Cloudflare cache, so no database is needed */
const MINUTE = 60_000;

export async function isOverLimit({ ip, url }, { name, limitPerMinute }) {
  if (!ip) return false;
  const key = [url.origin, name, encodeURIComponent(network(ip)), Math.floor(Date.now() / MINUTE)].join('/');
  const cache = await caches.open('woocommerce-guard');
  const saved = await cache.match(key);
  const count = (saved ? Number(await saved.text()) : 0) + 1;
  if (count > limitPerMinute) return true;
  await cache.put(key, new Response(String(count), { headers: { 'cache-control': 'max-age=70' } }));
  return false;
}

/** One IPv6 connection has many addresses, so count its /64 network */
function network(ip) {
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
}
