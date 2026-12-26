/** Reads a plain form or JSON */
import { createField } from './field.js';

const TOO_MANY = { problem: 'too-many-fields' };

/** @returns {{ body: object[] } | { problem: string }} */
export function parseText(data, type, { maxFields }) {
  const text = new TextDecoder().decode(data);
  if (type === 'application/x-www-form-urlencoded') {
    if (text.split('&', maxFields + 1).length > maxFields) return TOO_MANY;
    return { body: Array.from(new URLSearchParams(text), ([name, value]) => createField(name, value)) };
  }
  const body = parseJson(text, maxFields) || [createField('body', text)];
  return body.length > maxFields ? TOO_MANY : { body };
}

/** Lists all values in a JSON text, or returns null when it is not JSON */
function parseJson(text, maxFields) {
  try {
    const fields = [];
    collect(JSON.parse(text), '', fields, maxFields);
    return fields;
  } catch {
    return null;
  }
}

function collect(value, name, fields, maxFields) {
  if (fields.length > maxFields || value === null) return;
  if (typeof value !== 'object') {
    fields.push(createField(name, String(value)));
    return;
  }
  for (const [key, child] of Object.entries(value))
    collect(child, Array.isArray(value) ? name : key, fields, maxFields);
}
