/** Builds request bodies */

export function randomBytes(size) {
  const data = new Uint8Array(size);
  for (let at = 0; at < size; at += 65536) crypto.getRandomValues(data.subarray(at, Math.min(at + 65536, size)));
  return data;
}

export function toBytes(value) {
  return typeof value === 'string' ? new TextEncoder().encode(value) : value;
}

export function join(...parts) {
  const all = parts.map(toBytes);
  const data = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    data.set(part, at);
    at += part.length;
  }
  return data;
}

/** A form with files the way a browser sends it. A field is [name, value], a file is [name, content, file name]. */
export function multipart(fields, mark = '----WebKitFormBoundaryAbCdEfGhIjKlMnOp') {
  const parts = fields.flatMap(([name, value, fileName]) => {
    const file = fileName === undefined ? '' : `; filename="${fileName}"\r\nContent-Type: application/octet-stream`;
    return [`--${mark}\r\nContent-Disposition: form-data; name="${name}"${file}\r\n\r\n`, value, '\r\n'];
  });
  return { body: join(...parts, `--${mark}--\r\n`), type: `multipart/form-data; boundary=${mark}` };
}
