/** Forms with files: what browsers send must pass, and a layout that could hide something must not */
import { describe, it } from 'vitest';
import { multipart, randomBytes } from './support/forms.js';
import { AJAX, CUSTOMER, expectPass, expectStop } from './support/store.js';

const EXPLOIT = 'fusion_get_widget_markup';
const TYPE = 'multipart/form-data; boundary=XyZ';
const DISPOSITION = 'Content-Disposition: form-data; ';
const ACTION = [`${DISPOSITION}name="action"`, EXPLOIT];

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
      ['action', 'seed_confirm'],
      ['empty', ''],
      ['name', 'say "hi" \\o/'],
      ['slip', randomBytes(200000), 'slip%22 (1).JPG'],
    ];
    const type = `multipart/form-data; charset=utf-8; boundary=${quote}${mark}${quote}`;
    await expectPass('/wp-admin/admin-post.php', { raw: multipart(fields, mark).body, type, headers: CUSTOMER });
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
      rawForm([[`${DISPOSITION}name="f"; filename="a.png"`, '\n--\r\n--abc\r\n--Xy\r\nx-XyZ\r\nname="action"']]),
    ],
    ['form without fields', '--XyZ--\r\n'],
  ])('%s', async (_, raw) => {
    await expectPass('/wp-admin/admin-post.php', { raw, type: TYPE, headers: CUSTOMER });
  });

  it('PHP cannot read a form without a mark name, so it is harmless', async () => {
    await expectPass(AJAX, { raw: 'action=' + EXPLOIT, type: 'multipart/form-data', headers: CUSTOMER });
  });
});

describe('rare but valid layouts are read', () => {
  it.each([
    ['lines without CR', rawForm([ACTION], { line: '\n' }), TYPE],
    ['name without quotes', rawForm([[`${DISPOSITION}name=action`, EXPLOIT]]), TYPE],
    ['capitals in the type', rawForm([ACTION]), 'Multipart/Form-Data; Boundary=XyZ'],
    ['empty line at the start', '\r\n' + rawForm([ACTION]), TYPE],
    ['bare line end at the start', '\n' + rawForm([ACTION]), TYPE],
    [
      'misleading file name in another header',
      rawForm([[`Content-Type: text/plain; filename="a.jpg"\r\n${ACTION[0]}`, EXPLOIT]]),
      TYPE,
    ],
  ])('%s', async (_, raw, type) => {
    await expectStop('plugin-exploit', AJAX, { raw, type, headers: CUSTOMER });
  });
});

describe('layouts that could hide something', () => {
  it.each([
    ['name given twice', rawForm([[`${DISPOSITION}name="x"; name="action"`, EXPLOIT]])],
    ['space before the equals sign', rawForm([[`${DISPOSITION}name="action"; name ="x"`, EXPLOIT]])],
    ['single quotes', rawForm([[`${DISPOSITION}name='action'`, EXPLOIT]])],
    ['two disposition headers', rawForm([[`${ACTION[0]}\r\n${DISPOSITION}name="f"; filename="a.jpg"`, EXPLOIT]])],
    ['no disposition header', rawForm([['Content-Type: text/plain', EXPLOIT]])],
    ['disposition of another kind', rawForm([['Content-Disposition: attachment; name="action"', EXPLOIT]])],
    ['disposition without a name', rawForm([['Content-Disposition: form-data', EXPLOIT]])],
    ['file without a field name', rawForm([[`${DISPOSITION}filename="a.jpg"`, EXPLOIT]])],
    ['folded header', rawForm([[`${DISPOSITION}name="x"\r\n ; name="action"`, EXPLOIT]])],
    ['header without a colon', rawForm([[`${DISPOSITION}name="x"\r\n; name="action"`, EXPLOIT]])],
    ['escaped quote that hides a file name', rawForm([[`${DISPOSITION}name="action\\"; filename="a.jpg"`, EXPLOIT]])],
    ['hidden end of a name', rawForm([[`${DISPOSITION}name="action\0x"`, EXPLOIT]])],
    ['header above 4 KB', rawForm([[`${ACTION[0]}; pad="${'x'.repeat(6000)}"`, EXPLOIT]])],
    [
      'text after a mark',
      `--XyZ\r\n${DISPOSITION}name="a"\r\n\r\n1\r\n--XyZjunk\r\n${DISPOSITION}name="d"; filename="d.jpg"\r\n${rawForm([ACTION])}`,
    ],
    ['mark in the middle of a line', `--XyZ\r\n${DISPOSITION}name="a"; filename=""\r\n\r\nx${rawForm([ACTION])}`],
    ['mark directly after a header', `--XyZ\r\n${DISPOSITION}name="a"; filename=""\r\n\r\n${rawForm([ACTION])}`],
    ['text before the first mark', 'x'.repeat(5120) + rawForm([ACTION])],
    ['first mark with another name', `--XyA\r\n${ACTION[0]}\r\n\r\n${EXPLOIT}\r\n--XyZ--\r\n`],
    [
      'part after the closing mark',
      `${rawForm([[`${DISPOSITION}name="a"`, '1']])}${ACTION[0]}\r\n\r\n${EXPLOIT}\r\n--XyZ--\r\n`,
    ],
    ['spaces after the closing mark', rawForm([[`${DISPOSITION}name="a"`, '1']]) + ' '.repeat(200)],
    ['half a closing mark', `--XyZ\r\n${DISPOSITION}name="a"\r\n\r\n1\r\n--XyZ-\r\n`],
    ['no closing mark', `--XyZ\r\n${ACTION[0]}\r\n\r\n${EXPLOIT}`],
    ['header without an end', `--XyZ\r\n${ACTION[0]}`],
  ])('%s', async (_, raw) => {
    await expectStop('form-format', AJAX, { raw, type: TYPE, headers: CUSTOMER });
  });

  it.each([
    ['space before the mark name', 'multipart/form-data; boundary= XyZ', ' XyZ'],
    ['empty mark name', 'multipart/form-data; boundary=', ''],
    ['another word before the mark name', 'multipart/form-data; xboundaryx=XyZ; boundary=abc', 'XyZ'],
  ])('%s', async (_, type, mark) => {
    await expectStop('form-format', AJAX, { raw: rawForm([ACTION], { mark }), type, headers: CUSTOMER });
  });
});
