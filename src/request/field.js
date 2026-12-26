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
 * @returns {{ name: string, base: string, value: string, texts: string[] }}
 *   name with its [keys], base without them, value as sent, and all texts that a rule compares
 */
export function createField(rawName, value) {
  const clean = rawName.split('\0')[0].trimStart();
  const open = clean.indexOf('[');
  const isList = open > 0 && clean.includes(']', open);
  const base = (isList ? clean.slice(0, open) : clean).replace(/[ .[]/g, '_');
  return { name: base + clean.slice(base.length), base, value, texts: listTexts(value) };
}

/** A form inside of a field, name=Ann+Lee&note=hi, has + for a space. Avada and jQuery send forms like this. */
const INNER_FORM = /^[^\s=]+=\S*\+/;

/** The value as sent, with hidden encoding removed, and without comments. Equal texts are listed only once. */
export function listTexts(value) {
  const sent = value.trim();
  const text = decode(INNER_FORM.test(sent) ? sent.replaceAll('+', ' ') : value).trim();
  const plain = removeComments(text);
  const texts = [sent];
  if (text !== sent) texts.push(text);
  if (plain !== text) texts.push(plain);
  return texts;
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', lpar: '(', tab: '\t', newline: '\n' };

const LAYERS = 5; // more layers than any program removes

/** Removes encoding that hides text, also when several kinds lie on top of each other */
export function decode(value) {
  let text = value;
  for (let layer = 0; layer < LAYERS; layer++) {
    const next = decodeLayer(text);
    if (next === text) break;
    text = next;
  }
  return text;
}

/** \u003c, \x3c, %3C, &#60;, &#x3c;, &lt; and NUL */
function decodeLayer(value) {
  return value
    .replace(/(?<!\\)\\+(?:u00|x)([0-7][0-9a-f])/gi, (_, hex) => fromHex(hex))
    .replace(/(%[0-9a-f]{2})+/gi, decodePercent)
    .replace(/&#(?:x0*([0-9a-f]{1,5})|0*(\d{1,6}));?/gi, (_, hex, decimal) =>
      hex ? fromHex(hex) : String.fromCodePoint(Number(decimal)),
    )
    .replace(/&(lt|gt|quot|apos|colon|lpar|tab|newline);/gi, (_, name) => ENTITIES[name.toLowerCase()])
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

/** SQL and PHP read a comment as a space, so it can hide a command. SQL also runs the text after /*! */
function removeComments(text) {
  const hasBlock = text.lastIndexOf('*/') > text.indexOf('/*');
  const plain = hasBlock
    ? replaceUpTo(text, '*/', /\/\*!\d*|\/\*[^]*?\*\/|\*\//g).replaceAll(' (', '(') // sleep/**/(5)
    : text;
  return replaceUpTo(plain, '\n', /(#|--|\/\/)[^\n]*\n/g);
}

/** Replaces only up to the last end, because the search for an end that is missing would be slow */
function replaceUpTo(text, end, pattern) {
  const at = text.lastIndexOf(end) + end.length;
  return text.slice(0, at).replace(pattern, ' ') + text.slice(at);
}
