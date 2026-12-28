/** What people write in a form or a search must pass, also when it looks a little like an attack */
import { it } from 'vitest';
import { CUSTOMER, expectPass } from './support/store.js';

it.each([
  'Transfer from Union Bank done, select color: black',
  'Western Union, please select black (all sizes)',
  'weight < 3 kg and > 1 kg',
  'love it <3 <3',
  'room &#12; floor 3',
  'black or brown = ok, "large" or "small"',
  'Payment system (2C2P) does not work',
  'item on sale = yes',
  'wait... please',
  'https://maps.google.com/?q=13.7,100.5&z=15',
  'size=M or L?',
  'Java and script writing: basic',
  'Java script: basic course',
  "I want the 12\" and color = brown, men's or women's = same size",
  '100% cotton, 50%off',
  '{"note":"line 1\\u000aline 2"}',
  'please select from the options below',
  'cannot sleep (8 hours) without it, Good Sleep (2 pack)',
  'the payment system ("2C2P") or system (KBank (PromptPay)) is slow',
  'system ($100 fee) and exec (director)',
  'drop table for camping; table runner',
  'what is the height and length (cm)?',
  'size 40 or 41 = 2 pairs, where 1 = small',
  'come to the shop online = cheaper, on time = good',
  'A&B &amp; C &lt;3 &quot;D&quot;',
  'order #12\nblack -- not brown\nhttps://a.example // thank you\n',
  '/* a note */ and more',
  'I want the "Slim" and black -- thanks',
  '12" or 14 -- which one is better?',
  'confirm(2) please, "ok", confirm (yes)',
  'wallet/etc/group order and more../less',
  'date ..../..../....',
  'curl iron and wget: https://a.example/',
  '[size M = 2, L = 1] please',
  '[Pre-order] color = black',
  '[Note: 2 bags] [gift for = mom]',
  'order [12] "black" = 1',
  'size {S, M, L} or {user name}',
  'ad {{site_source_name}} and {campaign, group}',
  '<!-- wp:paragraph -->Pasted from an editor<!-- /wp:paragraph -->',
  'the brown one <-- this one --> not the black one',
  'come <b>on</b> time, <i>size</i> = 5, 100% ok',
  'size <40 or >45, on 5%-10% sale = good',
  'size < medium & colour = black',
  'price < normal price, name on the bag: Ann',
  "color: black|brown|'navy', the hyperlink(s) do not work",
  'the import data (xml) = ok, = image (1)',
])('%s', async (note) => {
  await expectPass('/', { form: { note }, headers: CUSTOMER });
  await expectPass('/?s=' + encodeURIComponent(note));
});

it('names that a form builder gives to its fields', async () => {
  const form = {
    'Your name (required)': 'Ann',
    "Men's or women's": 'yes',
    'Size 40 or 41': '2',
    'Colour on the outside / inside': 'black = ok',
    '\u0e0a\u0e37\u0e48\u0e2d': 'Ann',
  };
  await expectPass('/', { form, headers: CUSTOMER });
  await expectPass('/', { json: form, headers: CUSTOMER });
  await expectPass('/', { files: Object.entries(form), headers: CUSTOMER });
});
