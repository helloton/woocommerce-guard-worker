/**
 * Finds doors of WordPress and its plugins that no visitor of a store uses.
 * Every plugin opens some, and many holes that nobody knows yet are behind them.
 */
const FORMS = ['application/x-www-form-urlencoded', 'multipart/form-data'];
const API = '/wp-json/';

/** The action of a background request is missing, or it is only for staff */
export function isUnusedAction({ site, query, body, type }) {
  // PHP reads the action from the address and from forms, but not from JSON. The two can differ, so both must be open.
  const actions = [...query.named('action'), ...(FORMS.includes(type) ? body.named('action') : [])];
  return actions.length === 0 || !actions.every(({ name, value }) => name === 'action' && site.isVisitorAction(value));
}

/** The site has named the forms on its pages, and this is none of them */
export function isUnusedForm(visit) {
  const { site, body } = visit;
  if (site.visitorForms === null || body.all.some(({ base }) => site.isVisitorForm(base))) return false;
  // The log names the form by its first field. An unusual name could hold what a visitor wrote.
  visit.found = body.all.find(({ base }) => /^[\w-]{1,80}$/.test(base))?.base;
  return true;
}

/** The part of the REST API is only for staff */
export function isUnusedApi({ site, path }) {
  const at = path.toLowerCase().indexOf(API);
  return at < 0 || !site.isVisitorApi(path.slice(at + API.length));
}
