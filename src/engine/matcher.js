/** The rule language: turns conditions and values into functions. Described in docs/rules.md. */

/** Turns { condition: value } into a function that tests a visit. In a list, one match is enough. */
export function createMatcher(match) {
  if (Array.isArray(match)) {
    const any = match.map(createMatcher);
    return (visit) => any.some((test) => test(visit));
  }
  const { except = [], ...conditions } = match;
  const isExcepted = createTester(except);
  return createAll(Object.entries(conditions).map(([name, want]) => createCondition(name, want, isExcepted)));
}

function createAll(tests) {
  return tests.length === 1 ? tests[0] : (visit) => tests.every((test) => test(visit));
}

function createCondition(name, want, isExcepted) {
  switch (name) {
    case 'test':
      return want;
    case 'any':
      return createMatcher(want);
    case 'not': {
      const test = createMatcher(want);
      return (visit) => !test(visit);
    }
    case 'file': {
      const test = createTester(want);
      return (visit) => visit.files.some((file) => file.value !== '' && hasText(file, test, visit));
    }
    case 'cf':
      return createConnectionCondition(want);
    case 'field':
      return createFieldCondition(['query', 'body'], want, isExcepted);
    case 'query':
    case 'body':
    case 'header':
      return createFieldCondition([name], want, isExcepted);
    default: {
      const test = createTester(want);
      return (visit) => test(visit[name], visit);
    }
  }
}

/** Each fact that Cloudflare knows about the connection must exist and have a matching value */
function createConnectionCondition(want) {
  const pairs = Object.entries(want).map(([key, value]) => [key, createTester(value)]);
  return (visit) =>
    pairs.every(([key, test]) => {
      const value = visit.request.cf?.[key];
      return value !== undefined && test(value, visit);
    });
}

/** For each pair of name and value, one field must match both */
function createFieldCondition(lists, want, isExcepted) {
  const pairs = Array.isArray(want) ? want : Object.entries(want);
  return createAll(
    pairs.map(([name, value]) => {
      const test = createTester(value);
      const isMatch = (field, visit) => !isExcepted(field.name) && hasText(field, test, visit);
      const names = [name].flat();
      return names.every(isPlainName) ? createLookup(lists, names, isMatch) : createSearch(lists, name, isMatch);
    }),
  );
}

function isPlainName(name) {
  return typeof name === 'string' && /^[\w-]+$/.test(name);
}

/** Finds the fields with these names at once, because the fields have an index */
function createLookup(lists, names, isMatch) {
  const keys = names.map((name) => name.toLowerCase());
  return (visit) =>
    lists.some((list) => keys.some((key) => visit[list].named(key).some((field) => isMatch(field, visit))));
}

/** Looks at every field, because the name is a pattern */
function createSearch(lists, name, isMatch) {
  const isName = createTester(name);
  return (visit) =>
    lists.some((list) =>
      visit[list].all.some((field) => (isName(field.name) || isName(field.base)) && isMatch(field, visit)),
    );
}

/** One of the texts of a field must match. The log then names this field. */
function hasText(field, test, visit) {
  if (test !== isAnything && !field.texts.some((text) => test(text, visit))) return false;
  visit.found = field.base;
  return true;
}

/** Turns one value into a function that tests text, a number or a yes/no fact */
export function createTester(want) {
  if (typeof want === 'function') return want;
  if (typeof want === 'boolean') return (value) => Boolean(value) === want;
  if (want instanceof RegExp) return createPattern(want.source, want.flags.replace(/[gy]/g, ''));
  if (Array.isArray(want)) return createListTester(want);
  if (typeof want === 'object') return 'regex' in want ? createPattern(want.regex, 'i') : createRange(want);
  return createWildcard(String(want).toLowerCase());
}

/** Plain texts are found at once, also in a long list. All other values are tried one after another. */
function createListTester(list) {
  const isPlain = (want) => typeof want === 'string' && !want.includes('*');
  const texts = new Set(list.filter(isPlain).map((want) => want.toLowerCase()));
  const tests = list.filter((want) => !isPlain(want)).map(createTester);
  return (value, visit) =>
    (texts.size > 0 && texts.has(String(value).toLowerCase())) || tests.some((test) => test(value, visit));
}

function createPattern(source, flags) {
  const pattern = new RegExp(source, flags);
  return (value) => pattern.test(value);
}

function createRange({ above = -Infinity, below = Infinity }) {
  return (value) => Number(value) > above && Number(value) < below;
}

function isAnything() {
  return true;
}

/** Text in any letter case, where * stands for any text. Searches from left to right, so long text stays fast. */
function createWildcard(want) {
  const parts = want.split('*');
  if (parts.length === 1) return (value) => String(value).toLowerCase() === want;
  if (parts.every((part) => part === '')) return isAnything;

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
