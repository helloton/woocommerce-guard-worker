/** Settings for every store. The SITES variable can change each of them, for all stores or for one. */
export const DEFAULTS = {
  /** 'block', 'log' (record only) or 'off' */
  mode: 'log',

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

  /** Changes to rules by name, for example { 'order-rate': { limitPerMinute: 20 }, 'upload-type': { mode: 'log' } } */
  rules: {},

  /** More rules, written like the ones in rules.js */
  extraRules: [],

  /** Requests that are never stopped, written like the match of a rule */
  allow: [],
};
