/**
 * Reads a form with files. Keeps the text and the file names, and skips the file contents to save CPU.
 *
 * Accepts only the standard layout that browsers send, because PHP may read any other layout differently.
 * Then an attack could be visible to WordPress but not to this Worker.
 */
import { Field, FieldList } from './field.js';

const CR = 13;
const LF = 10;
const DASH = 45;
const MAX_HEADER = 4096;
const MOST_FILES = 20; // PHP accepts no more, but keeps the names of all of them in its memory

const ODD = { problem: 'form-format' };

/** @returns {{ body: FieldList, files: Field[] } | { problem: string }} */
export function parseMultipart(data, type, { maxFields, maxFormKB }) {
  const body = new FieldList();
  const files = [];
  if (!/boundary/i.test(type)) return { body, files }; // PHP cannot read it either

  const boundary =
    /^multipart\/form-data;\s*(?:charset=[\w-]+;\s*)?boundary=(?:"([^"]{1,200})"|([^\s",;]{1,200}))(?:;|$)/i.exec(type);
  if (!boundary) return ODD;
  const mark = new TextEncoder().encode('--' + (boundary[1] || boundary[2]));
  const findMark = createSearch(mark);
  const utf8 = new TextDecoder();

  // The first mark is at the start, after at most one empty line
  let at = 0;
  if (data[at] === CR) at++;
  if (data[at] === LF) at++;
  if (!mark.every((byte, i) => data[at + i] === byte)) return ODD;

  let textSize = 0;
  while (body.all.length + files.length <= maxFields && files.length <= MOST_FILES) {
    let lineEnd = at + mark.length;
    if (data[lineEnd] === DASH && data[lineEnd + 1] === DASH) {
      // Closing mark: nothing may follow it
      const rest = data.subarray(lineEnd + 2);
      return rest.length < 100 && utf8.decode(rest).trim() === '' ? { body, files } : ODD;
    }
    if (data[lineEnd] === CR) lineEnd++;
    if (data[lineEnd] !== LF) return ODD;

    const start = findContent(data, lineEnd);
    const part = start && parseHeader(utf8.decode(data.subarray(lineEnd + 1, start)));
    if (!part) return ODD;

    at = findMark(data, start);
    // A mark must start a new line. In the middle of a line it hides data.
    if (at <= start || data[at - 1] !== LF) return ODD;
    if (part.filename !== undefined) {
      body.checkName(part.name);
      files.push(new Field(part.name, part.filename));
      continue;
    }
    const end = data[at - 2] === CR ? at - 2 : at - 1;
    textSize += end - start;
    if (textSize > maxFormKB * 1024) return { problem: 'too-large' };
    body.add(part.name, utf8.decode(data.subarray(start, end)));
  }
  return { problem: 'too-many-fields' };
}

/** The headers of a part end with an empty line. Returns the position after it, or 0 when there is none nearby. */
function findContent(data, lineEnd) {
  for (let at = lineEnd; at >= 0 && at - lineEnd < MAX_HEADER; at = data.indexOf(LF, at + 1)) {
    const next = data[at + 1] === CR ? at + 2 : at + 1;
    if (data[next] === LF) return next + 1;
  }
  return 0;
}

/** Reads name and filename from the headers of a part, or returns null when the layout is not standard */
function parseHeader(header) {
  const lines = header.split(/\r?\n/).filter(Boolean);
  if (!lines.every((line) => /^[\w-]+:[^\r\0]*$/.test(line))) return null;
  const dispositions = lines.filter((line) => /^content-disposition:/i.test(line));
  const params = dispositions.length === 1 && /^[^:]+:[ \t]*form-data([^]*)$/i.exec(dispositions[0])?.[1];
  return params ? parseParams(params) : null;
}

/** Reads ; key="value" pairs. PHP uses the last of two equal keys, so a second one is refused. */
function parseParams(params) {
  const found = {};
  let length = 0;
  const pairs = params.matchAll(
    /[ \t]*;[ \t]*([\w*-]+)=(?:"((?:\\"|[^"\\]|\\(?!"))*)"|((?:[\w-]+'[\w-]*')?[^\s;="'\\]+))/gy,
  );
  for (const [pair, rawKey, quoted, bare] of pairs) {
    const key = rawKey.toLowerCase();
    if (key in found) return null;
    found[key] = quoted === undefined ? bare : quoted.replace(/\\([\\"])/g, '$1');
    length += pair.length;
  }
  const isComplete = params.slice(length).trim() === '';
  return isComplete && found.name ? found : null;
}

/** Searches for the mark and jumps many bytes at a time (Boyer-Moore-Horspool) */
function createSearch(mark) {
  const size = mark.length;
  const jump = new Uint16Array(256).fill(size);
  for (let i = 0; i < size - 1; i++) jump[mark[i]] = size - 1 - i;
  return (data, from) => {
    for (let at = from; at <= data.length - size; at += jump[data[at + size - 1]]) {
      let i = size - 1;
      while (i >= 0 && data[at + i] === mark[i]) i--;
      if (i < 0) return at;
    }
    return -1;
  };
}
