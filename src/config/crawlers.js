/**
 * What the Worker adds to robots.txt, which WordPress writes only for wp-admin.
 * Each visit of a crawler costs a request of the daily quota and work for the web server.
 */

/** For all crawlers: what they may do with the texts, and addresses that show nothing new */
export const CRAWL_RULES = [
  'Content-Signal: search=yes, ai-input=yes, ai-train=no',
  'Disallow: /*/feed/',
  'Disallow: /wp-json/',
  'Disallow: /cdn-cgi/', // checks and statistics of Cloudflare
  'Allow: /cdn-cgi/scripts/', // starts the scripts of the page, also for a crawler
];

/** For shops: filters and sort orders make endless addresses with the same products, and a crawler has no cart */
export const SHOP_CRAWL_RULES = [
  'Disallow: /*?*add-to-cart=',
  'Disallow: /*?*wc-ajax=get_refreshed_fragments',
  'Disallow: /*?*orderby=',
  'Disallow: /*?*product_order=',
  'Disallow: /*?*product_count=',
  'Disallow: /*?*product_view=',
  'Disallow: /*?*filter_',
  'Disallow: /*?*query_type_',
  'Disallow: /*?*rating_filter=',
  'Disallow: /*?*min_price=',
  'Disallow: /*?*max_price=',
  'Disallow: /*?*yith_wcan=',
];

/**
 * Groups at the end of the file. The first one says no to the training of AI, for every company that follows it.
 * Google also takes it as a no to answers of Gemini, unless the file names Google-Extended.
 */
export const LAST_GROUPS = `User-agent: __usage_ai-training
Disallow: /

User-agent: Google-Extended
Allow: /
`;
