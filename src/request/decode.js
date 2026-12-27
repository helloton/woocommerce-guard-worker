/** Shows text the way a program behind the store may read it, because encoding and comments can hide an attack */

/** A form inside of a field, name=Ann+Lee&note=hi, has + for a space. Avada and jQuery send forms like this. */
const INNER_FORM = /^[^\S\n]*[^\s=]+=\S*\+/m;

/** The value as sent, with hidden encoding removed, and without comments. Equal texts are listed only once. */
export function listTexts(value) {
  const sent = value.trim();
  const text = decode(INNER_FORM.test(sent) ? sent.replaceAll('+', ' ') : sent).trim();
  return [...new Set([sent, text, removeComments(text)])];
}

/**
 * The texts of many values together, with one value per line.
 * Most values hide nothing. Then one search through all of them needs much less CPU than a search in each.
 */
export function joinTexts(values) {
  const sent = values.join('\n');
  const text = decode(sent);
  const lines = text.split('\n');
  // A comment and an inner form must be read on their own, because they could reach into the next value
  if (lines.length > values.length || text.includes('*/') || INNER_FORM.test(sent)) {
    return values.flatMap(listTexts).join('\n');
  }
  return [sent, ...lines.filter((line, i) => line !== values[i])].join('\n');
}

const LAYERS = 5; // more layers than any program removes

/** Removes encoding that hides text, also when several kinds lie on top of each other */
export function decode(value) {
  let text = value;
  for (let layer = 0; layer < LAYERS && /[\\%&\0]/.test(text); layer++) {
    const next = decodeLayer(text);
    if (next === text) break;
    text = next;
  }
  return text;
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', lpar: '(', tab: '\t', newline: '\n' };

/** \u003c, \x3c, %3C, &#60;, &#x3c;, &lt; and NUL */
function decodeLayer(value) {
  return decodePercent(value.replace(/(?<!\\)\\+(?:u00|x)([0-7][0-9a-f])/gi, (_, hex) => fromHex(hex)))
    .replace(/&#(?:x0*([0-9a-f]{1,5})|0*(\d{1,6}));?/gi, (_, hex, decimal) =>
      hex ? fromHex(hex) : String.fromCodePoint(Number(decimal)),
    )
    .replace(/&(lt|gt|quot|apos|colon|lpar|tab|newline);/gi, (_, name) => ENTITIES[name.toLowerCase()])
    .replaceAll('\0', '');
}

function decodePercent(text) {
  try {
    return decodeURIComponent(text); // many times faster than part by part
  } catch {
    return text.replace(/(%[0-9a-f]{2})+/gi, decodePart);
  }
}

function decodePart(part) {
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
