/** Runs the rules of a store against one visit */
import { isOverLimit } from '../checks/rate-limit.js';
import { isStaff } from '../checks/staff.js';
import { readBody } from '../request/body.js';
import { addFormFacts } from '../request/visit.js';

/**
 * @returns {Promise<{ rule: object, field: string | undefined, block: boolean } | null>}
 *   The rule that stops the visit, else the first rule that only records it, else null
 */
export async function inspect(visit) {
  const { site } = visit;
  await readBody(visit);
  addFormFacts(visit);
  if (site.isAllowed(visit)) return null;

  let noted = null;
  for (const rule of site.rules) {
    visit.found = undefined;
    if (!rule.isMatch(visit)) continue;
    const field = visit.found;
    // The limit comes first, because looking up staff costs a request to WordPress
    if (rule.limitPerMinute && !(await isOverLimit(visit, rule))) continue;
    if (!rule.appliesToStaff && (await isStaff(visit))) continue;

    if (site.mode === 'block' && !rule.isLogOnly(visit)) return { rule, field, block: true };
    noted ||= { rule, field, block: false };
  }
  return noted;
}
