/** Files, and how much a visitor may send */
import { describe, expect, it } from 'vitest';
import { randomBytes } from './support/forms.js';
import { CUSTOMER, expectPass, expectStop } from './support/store.js';

describe('uploads', () => {
  it.each([
    'shell.php',
    'shell.php.jpg',
    'shell.php;.jpg',
    'shell.php .jpg',
    'shell%2Ephp%00.jpg',
    'shell.PhP7',
    'image.svg',
    'page.html',
    'note.docx',
    'noextension',
    '.user.ini',
  ])('%s is refused', async (name) => {
    const { text } = await expectStop('upload-type', '/contact/', {
      files: [['file', 'content', name]],
      headers: CUSTOMER,
    });
    expect(text).toContain('Please attach an image or PDF.');
  });

  it.each(['photo.JPG', 'slip.pdf', 'image.webp', 'IMG_1.HEIC'])('%s is accepted', async (name) => {
    await expectPass('/contact/', { files: [['file', 'content', name]], headers: CUSTOMER });
  });
});

describe('size limits', () => {
  const LARGEST_FORM = 256 * 1024;

  it('accepts a form of exactly the largest size, and refuses one byte more', async () => {
    await expectPass('/', { form: 'a=' + 'x'.repeat(LARGEST_FORM - 2), headers: CUSTOMER });
    await expectStop('too-large', '/', { form: 'a=' + 'x'.repeat(LARGEST_FORM - 1), headers: CUSTOMER });
  });

  it('does the same when the size is hidden', async () => {
    await expectPass('/', { form: 'a=' + 'x'.repeat(LARGEST_FORM - 2), headers: CUSTOMER, hideSize: true });
    await expectStop('too-large', '/', {
      form: 'a=' + 'x'.repeat(LARGEST_FORM - 1),
      headers: CUSTOMER,
      hideSize: true,
    });
  });

  it('does the same for text next to a file', async () => {
    await expectPass('/', { files: [['a', 'x'.repeat(LARGEST_FORM)]], headers: CUSTOMER });
    await expectStop('too-large', '/', { files: [['a', 'x'.repeat(LARGEST_FORM + 1)]], headers: CUSTOMER });
  });

  it('refuses a file above 10 MB and says so', async () => {
    const { status, text } = await expectStop('too-large', '/', {
      files: [['a', randomBytes(11 * 1048576), 'a.jpg']],
      headers: CUSTOMER,
    });
    expect(status).toBe(413);
    expect(text).toContain('Please use a file under 10 MB.');
  });

  it.each([
    ['form', (count) => ({ form: Array(count).fill('a=1').join('&') })],
    ['JSON', (count) => ({ json: Array(count).fill(1) })],
    ['form with files', (count) => ({ files: Array(count).fill(['a', '1']) })],
  ])('accepts 2,000 fields in a %s, and refuses one more', async (_, build) => {
    await expectPass('/', { ...build(2000), headers: CUSTOMER });
    await expectStop('too-many-fields', '/', { ...build(2001), headers: CUSTOMER });
  });

  it('does the same for an address', async () => {
    await expectPass('/?' + Array(2000).fill('a').join('&'));
    await expectStop('too-many-fields', '/?' + Array(2001).fill('a').join('&'));
  });
});

describe('forms with a hidden size', () => {
  it('a normal form passes unchanged', async () => {
    await expectPass('/', { form: 'a=1&b=2', headers: CUSTOMER, hideSize: true });
  });

  it('a large file passes unchanged', async () => {
    await expectPass('/', { files: [['f', randomBytes(700000), 'a.jpg']], headers: CUSTOMER, hideSize: true });
  });

  it('an empty form passes', async () => {
    await expectPass('/', { raw: '', type: 'text/plain', headers: CUSTOMER, hideSize: true });
  });

  it('an attack is stopped', async () => {
    await expectStop('rest-route', '/', { form: 'rest_route=/wp/v2/users', headers: CUSTOMER, hideSize: true });
  });
});
