/** Small forms that PHP needs a lot of memory for. When it runs out of memory, its own holes open: CVE-2026-109618 */
import { describe, it } from 'vitest';
import { CUSTOMER, STAFF, expectPass, expectStop } from './support/store.js';

const headers = CUSTOMER;

function nameWith(levels) {
  return 'a' + '[x]'.repeat(levels);
}

function emptyFiles(count) {
  return Array.from({ length: count }, (_, i) => [`f${i}`, '', '']);
}

describe('names with many levels', () => {
  it.each([
    ['in an address', (name) => ['/?' + new URLSearchParams({ [name]: '1' }), {}]],
    ['in a form', (name) => ['/', { form: { b: '1', [name]: '1' }, headers }]],
    ['in a form with files', (name) => ['/', { files: [[name, '1']], headers }]],
    ['as the name of a file field', (name) => ['/', { files: [[name, '', '']], headers }]],
  ])('%s', async (_, build) => {
    await expectStop('form-format', ...build(nameWith(11)));
    await expectPass(...build(nameWith(10)));
  });

  it('are allowed for staff, because editors use them', async () => {
    await expectPass('/wp-admin/post.php', { form: { [nameWith(20)]: '1' }, headers: STAFF });
  });
});

describe('many files in one form', () => {
  it('are more than PHP accepts', async () => {
    await expectStop('too-many-fields', '/', { files: emptyFiles(21), headers });
    await expectPass('/', { files: emptyFiles(20), headers });
  });

  it('are allowed for staff', async () => {
    await expectPass('/wp-admin/async-upload.php', { files: emptyFiles(30), headers: STAFF });
  });
});
