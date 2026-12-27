/** Reads a plain form or JSON */
import { FieldList } from './field.js';

const TOO_MANY = { problem: 'too-many-fields' };

/** @returns {{ body: FieldList } | { problem: string }} */
export function parseForm(data, type, { maxFields }) {
  const text = new TextDecoder().decode(data);
  if (type === 'application/x-www-form-urlencoded') {
    if (hasMoreFields(text, maxFields)) return TOO_MANY;
    const body = new FieldList(new URLSearchParams(text));
    // Some plugins read JSON whatever the type says, so JSON sent as a form is read both ways
    if (/^\s*[[{]/.test(text)) addJson(body, text, maxFields);
    return { body };
  }
  const body = new FieldList();
  if (!addJson(body, text, maxFields)) body.add('body', text);
  return body.all.length > maxFields ? TOO_MANY : { body };
}

/** Counts the fields of a form or an address without reading them */
export function hasMoreFields(text, max) {
  return text.length > max && text.split('&', max + 1).length > max;
}

/** Adds all values in a JSON text, or returns false when it is not JSON */
function addJson(fields, text, maxFields) {
  try {
    collect(JSON.parse(text), '', fields, maxFields);
    return true;
  } catch {
    return false;
  }
}

function collect(value, name, fields, maxFields) {
  if (value === null || fields.all.length > maxFields) return;
  if (typeof value !== 'object') {
    fields.add(name, String(value));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    fields.checkName(key);
    collect(child, Array.isArray(value) ? name : key, fields, maxFields);
  }
}
