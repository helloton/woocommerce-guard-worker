/** The rule language: turns conditions and values into functions. Described in docs/rules.md. */

/** Turns { condition: value } into a function that tests a visit. In a list, one match is enough. */
export function createMatcher(match) {
  if (Array.isArray(match)) {
    const any = match.map(createMatcher);
    return (visit) => any.some((test) => test(visit));
  }
  const { except = [], ...conditions } = match;
  const isExcepted = createTester(except);
  const all = Object.entries(conditions).map(([name, want]) => createCondition(name, want, isExcepted));
  return (visit) => all.every((test) => test(visit));
}

function createCondition(name, want, isExcepted) {
  switch (name) {
    case 'test':
      return want;
    case 'not': {
      const test = createMatcher(want);
      return (visit) => !test(visit);
    }
    case 'file': {
      const test = createTester(want);
      return (visit) =>
        visit.files.some(
          (file) => file.value !== '' && (test(file.value, visit) || test(file.text, visit)) && remember(visit, file),
        );
    }
    case 'header':
      return createLookup(want, (visit, key) => visit.request.headers.get(key));
    case 'cf':
      return createLookup(want, (visit, key) => visit.request.cf?.[key]);
    case 'query':
    case 'body':
    case 'field':
      return createFieldCondition(name, want, isExcepted);
    default: {
      const test = createTester(want);
      return (visit) => test(visit[name], visit);
    }
  }
}

/** Each name must exist and have a matching value */
function createLookup(want, read) {
  const pairs = Object.entries(want).map(([key, value]) => [key, createTester(value)]);
  return (visit) =>
    pairs.every(([key, test]) => {
      const value = read(visit, key);
      return value !== null && value !== undefined && test(value, visit);
    });
}

/** For each pair of name and value, one field must match both */
function createFieldCondition(list, want, isExcepted) {
  const pairs = (Array.isArray(want) ? want : Object.entries(want)).map((pair) => pair.map(createTester));
  return (visit) =>
    pairs.every(([isName, isValue]) =>
      visit[list].some(
        (field) =>
          (isName(field.name) || isName(field.base)) &&
          !isExcepted(field.name) &&
          (isValue(field.value, visit) || isValue(field.text, visit)) &&
          remember(visit, field),
      ),
    );
}

/** Keeps the field that matched, for the log */
function remember(visit, field) {
  visit.found = field.base;
  return true;
}

/** Turns one value into a function that tests text, a number or a yes/no fact */
export function createTester(want) {
  if (typeof want === 'function') return want;
  if (typeof want === 'boolean') return (value) => Boolean(value) === want;
  if (want instanceof RegExp) return createPattern(want.source, want.flags.replace(/[gy]/g, ''));
  if (Array.isArray(want)) {
    const any = want.map(createTester);
    return (value, visit) => any.some((test) => test(value, visit));
  }
  if (typeof want === 'object') return 'regex' in want ? createPattern(want.regex, 'i') : createRange(want);
  return createWildcard(String(want).toLowerCase());
}

function createPattern(source, flags) {
  const pattern = new RegExp(source, flags);
  return (value) => pattern.test(value);
}

function createRange({ above = -Infinity, below = Infinity }) {
  return (value) => Number(value) > above && Number(value) < below;
}

/** Text in any letter case, where * stands for any text. Searches from left to right, so long text stays fast. */
function createWildcard(want) {
  const parts = want.split('*');
  if (parts.length === 1) return (value) => String(value).toLowerCase() === want;
  if (parts.every((part) => part === '')) return () => true;

  const first = parts.shift();
  const last = parts.pop();
  return (value) => {
    const text = String(value).toLowerCase();
    if (!text.startsWith(first) || !text.endsWith(last)) return false;
    let at = first.length;
    for (const part of parts) {
      at = text.indexOf(part, at);
      if (at < 0) return false;
      at += part.length;
    }
    return at + last.length <= text.length;
  };
}
