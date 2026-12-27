/** Finds the settings of a store in the SITES variable and prepares its rules */
import { DEFAULTS } from '../config/defaults.js';
import { RULES } from '../config/rules.js';
import { VISITOR_ACTIONS, VISITOR_APIS } from '../config/visitors.js';
import { createMatcher, createTester } from './matcher.js';

/** Prepared when the Worker starts, because that time does not count as CPU time of a request */
const BUILT_IN = RULES.map(prepareRule);

let prepared = new Map();
let preparedFrom;

/**
 * Settings of a store, from weak to strong: DEFAULTS, the entry "*", then the entry of the store.
 * The entry is shop.example.com, then example.com, then a name with *.
 *
 * @param {string} hostname
 * @param {object | string | undefined} variable The SITES variable, as JSON or as text
 */
export function findSite(hostname, variable) {
  const host = hostname.replace(/\.$/, ''); // "example.com." is another way to write "example.com"
  if (preparedFrom !== variable) {
    prepared = new Map();
    preparedFrom = variable;
  }
  if (!prepared.has(host)) prepared.set(host, prepareSite(host, variable));
  return prepared.get(host);
}

function prepareSite(host, variable) {
  const entries = (typeof variable === 'string' ? JSON.parse(variable) : variable) || {};
  const site = { ...DEFAULTS, ...entries['*'], ...entries[findEntry(host, Object.keys(entries))] };
  const known = [...BUILT_IN, ...site.extraRules.map(prepareRule)];
  reportMistakes(host, site, known);
  const rules = known
    .map((rule) => (rule.name in site.rules ? prepareRule({ ...rule, ...site.rules[rule.name] }) : rule))
    .filter((rule) => rule.mode !== 'off');
  return {
    ...site,
    host,
    rules,
    isAllowed: createMatcher(site.allow),
    isVisitorAction: createTester([VISITOR_ACTIONS, site.visitorActions].flat()),
    isVisitorApi: createTester([VISITOR_APIS, site.visitorApis].flat()),
    isVisitorForm: createTester([site.visitorForms ?? '*'].flat()),
  };
}

/** A misspelled name would leave a store with less protection than its owner believes, so the log says so */
function reportMistakes(host, site, known) {
  const mistakes = [
    ...Object.keys(site).filter((name) => !(name in DEFAULTS)),
    ...Object.keys(site.rules).filter((name) => !known.some((rule) => rule.name === name)),
    ...(['block', 'log', 'off'].includes(site.mode) ? [] : ['mode ' + site.mode]),
  ];
  if (mistakes.length === 0) return;
  console.error({ message: `guard settings: unknown ${mistakes.join(', ')} for ${host}`, guard: 'settings', host });
}

function prepareRule(rule) {
  return {
    ...rule,
    isMatch: createMatcher(rule.match),
    isLogOnly: rule.mode === 'log' ? () => true : createMatcher(rule.logOnlyWhen || []),
  };
}

function findEntry(host, names) {
  const labels = host.split('.');
  const parents = labels.map((_, i) => labels.slice(i).join('.'));
  const isPatternFor = (name) => name !== '*' && name.includes('*') && createTester(name)(host);
  return parents.find((name) => names.includes(name)) || names.find(isPatternFor);
}
