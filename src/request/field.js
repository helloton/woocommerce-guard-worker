/** Form fields and uploaded files, with their names the way PHP sees them */

/** Lists the fields of a form or an address, given as pairs of name and value */
export function listFields(pairs) {
  return Array.from(pairs).flatMap(([name, value]) => [createField(name, value), ...checkName(name)]);
}

/** An attack can also hide in a name, so an unusual name is listed as one more value */
export function checkName(rawName) {
  return /^[\w.:[\]-]*$/.test(rawName) ? [] : [createField('(name)', rawName)];
}

/**
 * One field or file. PHP cuts a name at NUL, drops spaces before it, and turns dots and spaces into _.
 *
 * @param {string} rawName
 * @param {string} value
 * @returns {{ name: string, base: string, value: string, text: string }}
 *   name with its [keys], base without them, value as sent, and text with hidden encoding removed
 */
export function createField(rawName, value) {
  const clean = rawName.split('\0')[0].trimStart();
  const open = clean.indexOf('[');
  const isList = open > 0 && clean.includes(']', open);
  const base = (isList ? clean.slice(0, open) : clean).replace(/[ .[]/g, '_');
  return { name: base + clean.slice(base.length), base, value, text: decode(value).trim() };
}

/** Removes encoding that hides text: \u003c, %3C (also twice), &#60; and NUL */
export function decode(value) {
  let text = value.replace(/\\u00([0-7][0-9a-f])/gi, (_, hex) => fromHex(hex));
  for (let round = 0; round < 2 && /%[0-9a-f]{2}/i.test(text); round++) {
    text = text.replace(/(%[0-9a-f]{2})+/gi, decodePercent);
  }
  return text
    .replace(/&#(?:x([0-9a-f]{1,5})|(\d{1,6}));?/gi, (_, hex, decimal) =>
      hex ? fromHex(hex) : String.fromCodePoint(Number(decimal)),
    )
    .replaceAll('\0', '');
}

function decodePercent(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    // Not valid UTF-8, so decode only the plain characters
    return part.replace(/%([0-7][0-9a-f])/gi, (_, hex) => fromHex(hex));
  }
}

function fromHex(hex) {
  return String.fromCodePoint(parseInt(hex, 16));
}
