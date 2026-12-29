/** Ways to do as a visitor what only staff may do. For wp-admin itself see staff.test.js. */
import { it } from 'vitest';
import { ACTION, AJAX, API, CUSTOMER, expectStop } from './support/store.js';

const headers = CUSTOMER;
const API_IN_FORM = { form: { rest_route: '/wp/v2/users' }, headers };

it.each([
  ['REST API through a form', 'rest-route', '/shop/', API_IN_FORM],
  ['REST API with a dot', 'rest-route', '/', { form: 'rest.route=/wp/v2/users', headers }],
  ['REST API with an open bracket', 'rest-route', '/', { form: 'rest%5Broute=/wp/v2/users', headers }],
  ['REST API with a hidden end of the name', 'rest-route', '/', { form: 'rest_route%00x=/wp/v2/users', headers }],
  ['REST API with an encoded letter', 'rest-route', '/?%72est_route=/wp/v2/users', {}],
  ['REST API behind the name of a static file', 'rest-route', '/x.css?%72est_route=/wp/v2/users', {}],
  ['REST API in JSON', 'rest-route', '/', { json: { a: null, rest_route: '/wp/v2/users' }, headers }],
  ['REST API with a made-up login header', 'rest-route', API, { ...API_IN_FORM, headers: { authorization: 'x' } }],
  ['sign-up as administrator', 'staff-role', '/my-account/', { form: { wp_user_role: 'administrator' }, headers }],
  ['sign-up with a role in a list', 'staff-role', '/my-account/', { form: { 'user[role]': 'shop_manager' }, headers }],
  ['sign-up with capabilities', 'staff-role', '/', { form: { 'wp_capabilities[administrator]': '1' }, headers }],
  ['names of accounts by number', 'user-scan', '/?author=1', {}],
  ['names of accounts by number, with an encoded letter', 'user-scan', '/?%61uthor=1', {}],
  ['names of accounts by number, as a list', 'user-scan', '/shop/?author[]=2', {}],
  ['names of accounts by number, behind the address of wp-admin', 'user-scan', '/wp-admin/x/?author=1', {}],
  ['page of wp-admin on a page of the store', 'admin-page', '/?page=some-plugin-export', {}],
  ['page of wp-admin behind a page number', 'admin-page', '/shop/?page=2&page=some-plugin', {}],
  ['page of wp-admin in the background', 'admin-page', AJAX, { form: { action: ACTION, page: 'a' }, headers }],
  ['settings of WordPress', 'admin-page', '/', { form: { option_page: 'general' }, headers }],
])('%s', async (_, rule, path, options) => {
  await expectStop(rule, path, options);
});
