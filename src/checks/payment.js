/**
 * Asks WooCommerce whether a payment result belongs to an order.
 *
 * The plugin of 2C2P cancels an order when the signature of a result is wrong, instead of ignoring the result. So a result
 * may only come to the address that the plugin gave to 2C2P for this order. This address holds the secret key of the order,
 * and only the gateway and the customer know it.
 */
const ORDER_ADDRESS = /^(.*\/)order-received\/(\d+)\/?$/;
const NO_KEY = 'none';
const PATIENCE = 10_000; // milliseconds

export async function isResultOfOrder({ url, query, body }) {
  const [, checkout, order] = ORDER_ADDRESS.exec(url.pathname) || [];
  const keys = url.searchParams.getAll('key');
  if (!order || keys.length !== 1 || !/^wc_\w+$/.test(keys[0])) return false;
  // The order in the form is the one that changes
  const orders = [...query.named('order_id'), ...body.named('order_id')];
  if (!orders.every(({ value }) => value === order)) return false;

  const page = `${url.origin}${checkout}order-pay/${order}/?key=`;
  try {
    const error = await readError(page + keys[0]);
    // WooCommerce shows the same error for every wrong key. Its text depends on the language of the store.
    return error === '' || error !== (await readError(page + NO_KEY));
  } catch {
    return true; // a real payment must never be lost
  }
}

async function readError(page) {
  const response = await fetch(page, {
    headers: { 'user-agent': 'WooCommerce Guard' },
    redirect: 'manual',
    signal: AbortSignal.timeout(PATIENCE),
  });
  const errors = (await response.text()).matchAll(
    /<(ul|div)[^>]* class="[^"]*(?:woocommerce-error|is-error)[^]*?<\/\1>/g,
  );
  return Array.from(errors, ([html]) => html.replace(/<[^>]*>|\s+/g, ' ').trim()).join('\n');
}
