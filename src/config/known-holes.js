/**
 * Known holes in WordPress, plugins and PHP that are open on every page, written like the match of a rule.
 * A hole behind a background request or the REST API needs no entry, because visitors.js names the few that stay open.
 */
import { BACKGROUND, LOGIN_PAGE, STAFF_FILES } from './traffic.js';

const CONTACT_FORM = { _wpcf7: '*' };
const ENDS_TEXT = /'(?!(s|t|d|m|re|ll|ve)\b)/i; // an apostrophe that is not in the middle of a word, such as men's
const POPUP_SETTINGS =
  /^(sg_popup_(preview_)?id$|sgpb-(is-preview|type|target|events|conditions|css-editor|html|(should|will|did)(open|close)))/i;

export const KNOWN_HOLES = [
  // WordPress shows the name from a login form again. Only another site would send a form with a script in it.
  { path: LOGIN_PAGE, method: 'POST', sameSite: false, not: { query: { loginSocial: '*' } } }, // CVE-2026-64638
  // It also shows changes in the Customizer that are not public yet, before versions 7.1.4 and 4.9.35
  { field: { wp_customize: '*' } },

  // Avada Builder. It runs any action of WordPress that is named in a dynamic value.
  { field: { render_logics: '*' } },
  { field: { '*dynamic_params*': /./ } },

  // Contact Form CFDB7 deletes files, and puts names and lists of a form into a command for the database
  { field: { '*cfdb7_file*': '*' } }, // CVE-2026-107652
  { body: CONTACT_FORM, field: [[/['"\\]/, '*']] }, // CVE-2025-4665
  { body: CONTACT_FORM, field: [[/\[/, ENDS_TEXT]] },

  // Popup Builder saves scripts, and a link with the number of a popup also opens a draft
  { field: [[POPUP_SETTINGS, '*']] }, // CVE-2023-6000, CVE-2026-112233

  // Post SMTP shows the mails of the store
  { field: { page: 'postman_*', log_id: '*' } }, // CVE-2025-11833

  // W3 Total Cache shows files of the server
  { field: { f_array: '*' } }, // CVE-2026-9282

  // WP-Optimize takes commands from a sign of life. A page only asks whether the login has ended.
  { field: { action: 'heartbeat' }, body: [[/^data\[(?!wp-auth-check\])/i, '*']] }, // CVE-2026-2712

  // All-in-One WP Migration saves the login of any request that starts all plugins
  { path: BACKGROUND, header: { authorization: 'basic *' } }, // CVE-2026-89064

  // All-In-One Security takes commands without a signature
  { body: { udrpc_message: '*', format: { below: 2 } } }, // CVE-2026-96825

  // Nextend Social Login lets another site take the login away from an account
  { query: { loginSocial: '*', action: 'unlink' }, sameSite: false }, // CVE-2025-13737

  // WPML has a login for shops with one domain per language, and changes translations without asking who sends the command
  { field: { wpml_sso_token_domain: '*' } }, // CVE-2026-76877
  { field: { icl_tm_action: '*' } },

  // WPCode switches all snippets off. Staff do this on their own pages.
  { field: { 'wpcode-safe-mode': '*' }, not: { path: [STAFF_FILES, LOGIN_PAGE] } }, // CVE-2026-101301

  // PHP itself, while it counts the progress of an upload
  { body: { php_session_upload_progress: '*' } }, // CVE-2026-109619, CVE-2026-115560
];
