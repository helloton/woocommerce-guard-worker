/** Settings for every store. The SITES variable can change each of them, for all stores or for one. */
export const DEFAULTS = {
  /** 'block', 'log' (record only) or 'off' */
  mode: 'log',

  /** Whether the site runs WooCommerce, which keeps customers out of wp-admin */
  shop: true,

  /** Countries where store staff use wp-admin */
  staffCountries: ['TH'],

  /** Addresses of the web server itself. Its own requests, such as WP-Cron, are not checked. */
  serverIPs: [],

  /** Largest quantity per product */
  maxQuantity: 999,

  /** Most fields in one form */
  maxFields: 2000,

  /** Largest amount of text from a customer */
  maxFormKB: 256,

  /** Largest file from a customer, such as a payment slip. A Worker has 128 MB of memory. */
  maxUploadMB: 10,

  /** Accepted file extensions, or null for everything that cannot run on the server */
  uploadTypes: null,

  /** Background requests that visitors of this store use in addition to the ones in visitors.js, by their action */
  visitorActions: [],

  /** Parts of the REST API that visitors of this store use in addition, for example ['wc/store/*'] */
  visitorApis: [],

  /** The forms on the pages of the site, by a field that only this form has, for example ['_wpcf7']. null allows every form. */
  visitorForms: null,

  /** Changes to rules by name, for example { 'order-rate': { limitPerMinute: 20 }, 'upload-type': { mode: 'log' } } */
  rules: {},

  /** More rules, written like the ones in rules.js */
  extraRules: [],

  /** Requests that are never stopped, written like the match of a rule */
  allow: [],

  /** Lines for all crawlers in robots.txt. Filters and sort orders only show the same products again. */
  crawlRules: [
    'Content-Signal: search=yes, ai-input=yes, ai-train=no',
    'Disallow: /*?*add-to-cart=',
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
  ],
};
