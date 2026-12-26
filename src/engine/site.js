/** Finds the settings of a store in the SITES variable and prepares its rules */
import { DEFAULTS } from '../config/defaults.js';
import { RULES } from '../config/rules.js';
import { createMatcher, createTester } from './matcher.js';

let prepared = new Map();
let preparedFrom;

/**
 * Settings of a store, from weak to strong: DEFAULTS, the entry "*", then the entry of the store.
 * The entry is shop.example.com, then example.com, then a name with *.
 *
 * @param {string} host
 * @param {object | string | undefined} variable The SITES variable, as JSON or as text
 */
export function findSite(host, variable) {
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
  const rules = [...RULES, ...site.extraRules]
    .map((rule) => ({ ...rule, ...site.rules[rule.name] }))
    .filter((rule) => rule.mode !== 'off')
    .map((rule) => ({
      ...rule,
      isMatch: createMatcher(rule.match),
      isLogOnly: rule.mode === 'log' ? () => true : createMatcher(rule.logOnlyWhen || []),
    }));
  return { ...site, rules, isAllowed: createMatcher(site.allow) };
}

function findEntry(host, names) {
  const labels = host.split('.');
  const parents = labels.map((_, i) => labels.slice(i).join('.'));
  const isPatternFor = (name) => name !== '*' && name.includes('*') && createTester(name)(host);
  return parents.find((name) => names.includes(name)) || names.find(isPatternFor);
}
