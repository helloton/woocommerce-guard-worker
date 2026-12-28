/** Form fields, uploaded files and headers, with their names the way PHP sees them */
import { listTexts } from './decode.js';

/** One field. An uploaded file is a field too, with its file name as the value. */
export class Field {
  #texts;

  /** PHP cuts a name at NUL, drops spaces before it, and turns dots and spaces into _ */
  constructor(rawName, value) {
    this.value = value;
    this.name = rawName;
    this.base = rawName; // the name without its [keys]
    if (/^[\w-]+$/.test(rawName)) return;

    const clean = rawName.split('\0')[0].trimStart();
    const open = clean.indexOf('[');
    const isList = open > 0 && clean.includes(']', open);
    this.base = (isList ? clean.slice(0, open) : clean).replace(/[ .[]/g, '_');
    this.name = this.base + clean.slice(this.base.length);
  }

  /** All texts that a rule compares: the value as sent, with hidden encoding removed, and without comments */
  get texts() {
    return (this.#texts ??= listTexts(this.value));
  }
}

const NONE = [];
/** PHP makes a list for each [ in a name. Many such names fill its memory with a small form: CVE-2026-109618 */
const MOST_LEVELS = 10;

/** The fields of an address or a form, with an index, because most rules ask only for a few names */
export class FieldList {
  all = [];
  hasDeepNames = false;
  #byName = new Map();

  /** @param {Iterable<[string, string]>} [pairs] name and value of each field */
  constructor(pairs = []) {
    for (const [name, value] of pairs) this.add(name, value);
  }

  add(rawName, value) {
    this.checkName(rawName, value);
    const field = new Field(rawName, value);
    this.all.push(field);
    const name = field.base.toLowerCase();
    const others = this.#byName.get(name);
    if (others) others.push(field);
    else this.#byName.set(name, [field]);
  }

  /** An attack can also hide in a name, or begin there: ?"onfocus=x(). So an unusual name is listed as one more value. */
  checkName(rawName, value) {
    if (!/^[\w.:[\]-]*$/.test(rawName)) {
      const rest = value === undefined ? '' : '=' + value.slice(0, 200);
      this.all.push(new Field('(name)', rawName + rest));
    }
    if (rawName.split('[', MOST_LEVELS + 2).length > MOST_LEVELS + 1) this.hasDeepNames = true;
  }

  /** The fields with this name, with or without [keys] behind it. The name is in small letters. */
  named(name) {
    return this.#byName.get(name) ?? NONE;
  }
}

/** The headers of a request as fields. They are read only when a rule asks for them. */
export class HeaderList {
  #headers;

  constructor(headers) {
    this.#headers = headers;
  }

  get all() {
    return Array.from(this.#headers, ([name, value]) => new Field(name, value));
  }

  named(name) {
    const value = this.#headers.get(name);
    return value === null ? NONE : [new Field(name, value)];
  }
}
