/** Forms with files: what browsers send must pass, and a layout that could hide something must not */
import { describe, it } from 'vitest';
import { multipart, randomBytes } from './support/forms.js';
import { CUSTOMER, expectPass, expectStop } from './support/store.js';

const EXPLOIT = 'W10=';
const TYPE = 'multipart/form-data; boundary=XyZ';
const DISPOSITION = 'Content-Disposition: form-data; ';
const FIELD = [`${DISPOSITION}name="render_logics"`, EXPLOIT]; // a known hole of a plugin

/** A form with full control over every line. A part is [headers, value]. */
function rawForm(parts, { mark = 'XyZ', line = '\r\n' } = {}) {
  return (
    parts.map(([header, value]) => ['--' + mark, header, '', value, ''].join(line)).join('') + `--${mark}--${line}`
  );
}

describe('browsers and common programs', () => {
  it.each([
    ['Chrome', '----WebKitFormBoundaryAbCdEfGhIjKlMnOp', ''],
    ['Firefox', '---------------------------9051914041544843365972754266', ''],
    ['.NET', '7d3e6f0c-1111-2222-3333-444455556666', '"'],
    ['curl', '------------------------d74496d66958873e', ''],
  ])('%s', async (_, mark, quote) => {
    const fields = [
      ['email', 'a@b.com'],
      ['empty', ''],
      ['name', 'say "hi" \\o/'],
      ['slip', randomBytes(200000), 'slip%22 (1).JPG'],
    ];
    const type = `multipart/form-data; charset=utf-8; boundary=${quote}${mark}${quote}`;
    await expectPass('/contact/', { raw: multipart(fields, mark).body, type, headers: CUSTOMER });
  });

  it.each([
    [
      'more headers in a part',
      rawForm([[`${DISPOSITION}name="a"\r\nContent-Transfer-Encoding: binary\r\nContent-Length: 1`, '1']]),
    ],
    ['file name in two forms', rawForm([[`${DISPOSITION}name=f; filename=a.jpg; filename*=utf-8''a.jpg`, 'abc']])],
    ['Windows path as a file name', rawForm([[`${DISPOSITION}name="f"; filename="C:\\Users\\me\\slip.jpg"`, 'abc']])],
    [
      'file with lines that look like a mark',
      rawForm([[`${DISPOSITION}name="f"; filename="a.png"`, '\n--\r\n--abc\r\n--Xy\r\nx-XyZ\r\nname="render_logics"']]),
    ],
    ['form without fields', '--XyZ--\r\n'],
  ])('%s', async (_, raw) => {
    await expectPass('/contact/', { raw, type: TYPE, headers: CUSTOMER });
  });

  it('PHP cannot read a form without a mark name, so it is harmless', async () => {
    await expectPass('/', { raw: 'render_logics=' + EXPLOIT, type: 'multipart/form-data', headers: CUSTOMER });
  });
});

describe('rare but valid layouts are read', () => {
  it.each([
    ['lines without CR', rawForm([FIELD], { line: '\n' }), TYPE],
    ['name without quotes', rawForm([[`${DISPOSITION}name=render_logics`, EXPLOIT]]), TYPE],
    ['capitals in the type', rawForm([FIELD]), 'Multipart/Form-Data; Boundary=XyZ'],
    ['empty line at the start', '\r\n' + rawForm([FIELD]), TYPE],
    ['bare line end at the start', '\n' + rawForm([FIELD]), TYPE],
    [
      'misleading file name in another header',
      rawForm([[`Content-Type: text/plain; filename="a.jpg"\r\n${FIELD[0]}`, EXPLOIT]]),
      TYPE,
    ],
  ])('%s', async (_, raw, type) => {
    await expectStop('plugin-exploit', '/', { raw, type, headers: CUSTOMER });
  });
});

describe('layouts that could hide something', () => {
  it.each([
    ['name given twice', rawForm([[`${DISPOSITION}name="x"; name="render_logics"`, EXPLOIT]])],
    ['space before the equals sign', rawForm([[`${DISPOSITION}name="render_logics"; name ="x"`, EXPLOIT]])],
    ['single quotes', rawForm([[`${DISPOSITION}name='render_logics'`, EXPLOIT]])],
    ['two disposition headers', rawForm([[`${FIELD[0]}\r\n${DISPOSITION}name="f"; filename="a.jpg"`, EXPLOIT]])],
    ['no disposition header', rawForm([['Content-Type: text/plain', EXPLOIT]])],
    ['disposition of another kind', rawForm([['Content-Disposition: attachment; name="render_logics"', EXPLOIT]])],
    ['disposition without a name', rawForm([['Content-Disposition: form-data', EXPLOIT]])],
    ['file without a field name', rawForm([[`${DISPOSITION}filename="a.jpg"`, EXPLOIT]])],
    ['folded header', rawForm([[`${DISPOSITION}name="x"\r\n ; name="render_logics"`, EXPLOIT]])],
    ['header without a colon', rawForm([[`${DISPOSITION}name="x"\r\n; name="render_logics"`, EXPLOIT]])],
    [
      'escaped quote that hides a file name',
      rawForm([[`${DISPOSITION}name="render_logics\\"; filename="a.jpg"`, EXPLOIT]]),
    ],
    ['hidden end of a name', rawForm([[`${DISPOSITION}name="render_logics\0x"`, EXPLOIT]])],
    ['header above 4 KB', rawForm([[`${FIELD[0]}; pad="${'x'.repeat(6000)}"`, EXPLOIT]])],
    [
      'text after a mark',
      `--XyZ\r\n${DISPOSITION}name="a"\r\n\r\n1\r\n--XyZjunk\r\n${DISPOSITION}name="d"; filename="d.jpg"\r\n${rawForm([FIELD])}`,
    ],
    ['mark in the middle of a line', `--XyZ\r\n${DISPOSITION}name="a"; filename=""\r\n\r\nx${rawForm([FIELD])}`],
    ['mark directly after a header', `--XyZ\r\n${DISPOSITION}name="a"; filename=""\r\n\r\n${rawForm([FIELD])}`],
    ['text before the first mark', 'x'.repeat(5120) + rawForm([FIELD])],
    ['first mark with another name', `--XyA\r\n${FIELD[0]}\r\n\r\n${EXPLOIT}\r\n--XyZ--\r\n`],
    [
      'part after the closing mark',
      `${rawForm([[`${DISPOSITION}name="a"`, '1']])}${FIELD[0]}\r\n\r\n${EXPLOIT}\r\n--XyZ--\r\n`,
    ],
    ['spaces after the closing mark', rawForm([[`${DISPOSITION}name="a"`, '1']]) + ' '.repeat(200)],
    ['half a closing mark', `--XyZ\r\n${DISPOSITION}name="a"\r\n\r\n1\r\n--XyZ-\r\n`],
    ['no closing mark', `--XyZ\r\n${FIELD[0]}\r\n\r\n${EXPLOIT}`],
    ['header without an end', `--XyZ\r\n${FIELD[0]}`],
  ])('%s', async (_, raw) => {
    await expectStop('form-format', '/', { raw, type: TYPE, headers: CUSTOMER });
  });

  it.each([
    ['space before the mark name', 'multipart/form-data; boundary= XyZ', ' XyZ'],
    ['empty mark name', 'multipart/form-data; boundary=', ''],
    ['another word before the mark name', 'multipart/form-data; xboundaryx=XyZ; boundary=abc', 'XyZ'],
  ])('%s', async (_, type, mark) => {
    await expectStop('form-format', '/', { raw: rawForm([FIELD], { mark }), type, headers: CUSTOMER });
  });
});
