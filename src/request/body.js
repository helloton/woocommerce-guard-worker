/** Reads the form of a request once. The same bytes are sent on to the store. */
import { isStaff } from '../checks/staff.js';
import { API_CLIENT } from '../config/traffic.js';
import { createMatcher } from '../engine/matcher.js';
import { parseForm } from './form.js';
import { parseMultipart } from './multipart.js';

const KB = 1024;
const MB = 1024 * KB;
const BLOCK = 256 * KB; // many small reads need several times more CPU
const LARGE = 64 * KB;

const isApiClient = createMatcher(API_CLIENT);

/** Fills visit.body and visit.files, or sets visit.problem to 'too-large', 'too-many-fields' or 'form-format' */
export async function readBody(visit) {
  const { request, site } = visit;
  if (!request.body || /^(GET|HEAD)$/.test(visit.method)) return;
  const { size, type } = visit;
  if (size === 0 || isApiClient(visit)) return;
  // Staff save large pages and files, which need no check
  if (size > LARGE && (await isStaff(visit))) return;

  const isMultipart = type === 'multipart/form-data';
  const max = isMultipart ? site.maxUploadMB * MB : site.maxFormKB * KB;
  const data = await readData(visit, size, max);
  if (!data) {
    visit.problem = 'too-large';
    return;
  }
  Object.assign(
    visit,
    isMultipart ? parseMultipart(data, request.headers.get('content-type'), site) : parseForm(data, type, site),
  );
}

/** Returns the bytes, or null when there are more than max */
async function readData(visit, size, max) {
  const { request } = visit;
  if (size === Infinity) return readUnknownSize(request.clone().body, max);
  if (size > max) return null;
  visit.data = await readKnownSize(request.body, size);
  return visit.data;
}

/** One read, which needs less CPU than copying the request */
async function readKnownSize(stream, size) {
  const { value } = await stream.getReader({ mode: 'byob' }).readAtLeast(size, new Uint8Array(size));
  if (value.byteLength !== size) throw new Error('incomplete body'); // the visitor stopped sending, so send nothing on
  return value;
}

async function readUnknownSize(stream, max) {
  const reader = stream.getReader({ mode: 'byob' });
  const blocks = [];
  let total = 0;
  for (let done = false; !done;) {
    const next = await reader.readAtLeast(BLOCK, new Uint8Array(BLOCK));
    done = next.done;
    total += next.value.byteLength;
    if (total > max) return null;
    blocks.push(next.value);
  }
  return join(blocks, total);
}

function join(blocks, total) {
  const data = new Uint8Array(total);
  let at = 0;
  for (const block of blocks) {
    data.set(block, at);
    at += block.byteLength;
  }
  return data;
}
