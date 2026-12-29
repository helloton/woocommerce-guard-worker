# Rules

The built-in rules are in [`src/config/rules.js`](../src/config/rules.js). They run from top to bottom, and the first
one that matches decides. A rule that only records does not hide a later rule that stops. What the address or a header
alone gives away is stopped earlier, by the [firewall](firewall.md).

## Built-in rules

| Rule                    | Stops                                                                             | Staff |
| ----------------------- | --------------------------------------------------------------------------------- | ----- |
| `too-large`             | Forms and files above the limits                                                  | no    |
| `too-many-fields`       | Forms with more fields than `maxFields`, or more than 20 files                    | no    |
| `form-format`           | Forms that browsers never send, which can hide data or fill the memory of PHP     | no    |
| `plugin-exploit`        | Known holes in WordPress, plugins and PHP that are open on every page             | no    |
| `rest-route`            | REST API calls hidden in a form                                                   | no    |
| `user-scan`             | Attempts to collect the names of accounts                                         | no    |
| `unused-action`         | Background requests that no visitor needs                                         | no    |
| `unused-api`            | Parts of the REST API that no visitor needs                                       | no    |
| `admin-page`            | Names of pages of wp-admin, sent to a page of the store                           | no    |
| `admin-link`            | Links from outside with a command for wp-admin. Opens the page without it         | yes   |
| `login-first`           | Commands for wp-admin without a login of staff. Leads to the login page           | no    |
| `unused-form`           | Forms that the site does not have, when it names its forms. Leads to the page     | no    |
| `staff-role`            | Forms that ask for a staff role                                                   | no    |
| `payment-result-misuse` | Logins, carts and orders sent through the address of payment results              | no    |
| `payment-rate`          | More than 30 payment results of 2C2P per minute from one address                  | no    |
| `payment-forgery`       | Payment results of 2C2P for an order that the sender does not know                | no    |
| `script-injection`      | JavaScript and HTML that runs code                                                | no    |
| `sql-injection`         | SQL commands                                                                      | no    |
| `path-traversal`        | Paths to files that are not part of the site                                      | no    |
| `internal-address`      | The address where a cloud server shows its own keys                               | no    |
| `php-code`              | PHP code, code in the tags of page caches, commands for the server                | no    |
| `shortcode-injection`   | Shortcodes and Avada tokens, which many plugins run for everyone                  | no    |
| `formula-injection`     | Formulas that start a program when staff open the entries of a form in Excel      | no    |
| `object-injection`      | Serialized PHP objects                                                            | no    |
| `header-attack`         | Attack text in cookies and other headers                                          | yes   |
| `upload-type`           | Files that can run, or that are not in `uploadTypes`                              | no    |
| `order-quantity`        | Quantities that are negative, malformed or above `maxQuantity`                    | yes   |
| `order-origin`          | Orders that do not come from a page of the store                                  | yes   |
| `order-session`         | Orders without a shopping session                                                 | no    |
| `order-nonce`           | Orders without the security code of the checkout page                             | yes   |
| `order-field`           | Links, HTML or line breaks in names, addresses and phones, and HTML in the note   | yes   |
| `order-rate`            | More than 8 orders per minute from one visitor                                    | yes   |
| `account-rate`          | More than 10 logins, sign-ups or lost passwords per minute from one visitor       | no    |
| `form-rate`             | More than 20 forms, uploads, coupons or order lookups per minute from one visitor | no    |

"Staff" says whether the rule also applies to store staff.

The rules from `script-injection` to `object-injection` look at the values and names of fields, the names of files, and
the path. `header-attack` looks for the same text in headers. In payment results from a gateway, `script-injection` only
records, because a gateway may send back the name of a product with HTML, and a real payment must never be lost.

The holes behind `plugin-exploit` are in [`known-holes.js`](../src/config/known-holes.js), sorted by plugin. Two parts of
the rule are easy to notice:

- Links with `sg_popup_id` do not work. With such a link, Popup Builder opens a popup that is still a draft. A campaign
  that needs the link has to use another way to open its popup, for example a button on the page.
- The login form of WordPress only works on the site itself. A form on another domain cannot send a name and a password to
  `wp-login.php`.

`unused-action` and `unused-api` stop holes that nobody knows yet, and many known ones that need no rule of their own.
The list of what visitors use is in [`visitors.js`](../src/config/visitors.js), and a store
[can add more](configuration.md#open-more-for-visitors).

`unused-form` has an effect only for sites that name their forms in
[`visitorForms`](configuration.md#a-site-without-woocommerce). It sends the visitor to the same page again instead of
showing an error, because a page can arrive as a form too: after a challenge, Cloudflare may send the first visit on with
the method `POST`.

`admin-link` protects staff from links in mails, chats and on other websites. The browser sends their login with such a
link, and some plugins obey the address alone. So a link from outside may say which page of wp-admin to open, and nothing
else. The list of what it may say is `PAGE_FIELDS` in [`traffic.js`](../src/config/traffic.js). Text with quotes or
angle brackets is cut too, also for the login page, because a page that shows it could run it. The rule cannot know what
a service sends back when a plugin is connected to it. If such a connection fails, the log shows the name of the field.
Set the rule to `log` until the plugin is connected, or add the field to the list.

`login-first` closes wp-admin before WordPress does. WordPress loads every plugin before it asks for a login, and some
plugins already do what the address says. Visitors go to the login page, the same as in WordPress. So an entry in the
log can also be a member of staff whose login has ended.

`payment-forgery` is for the plugin of 2C2P up to version 7.0.3, which cancels an order when the signature of a result
is wrong. A real result comes to the address that the plugin made for this order, with the number and the secret key of
the order in it. The Worker asks WooCommerce whether the key is right. When WooCommerce does not answer, the result
passes, because a real payment must never be lost.

WordPress accepts most forms at every address, so no rule trusts the usual address of a form. A login that is sent to
the cart page counts like one on the account page.

Staff are exempt only for requests from the pages of the store. A dangerous link from a mail or another site is stopped
for them too.

## Write a rule

```js
{ name: 'my-rule', match: { path: '/shop/*', country: ['XX', 'YY'], field: { coupon: 'VIP*' } } }
```

All conditions in `{ }` must be true. In a list `[{ }, { }]`, one is enough. Rules for every store belong in
`src/config/rules.js`, together with a test. Rules for one store belong in `extraRules` of the
[`SITES` variable](configuration.md).

### Conditions

| Condition                              | Checks                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------- |
| `host`, `path`, `method`               | The address, without the part after `?`                                 |
| `country`, `asn`, `ip`                 | Where the visitor comes from                                            |
| `agent`, `referer`, `origin`, `cookie` | These headers                                                           |
| `type`, `size`                         | Kind of the body, for example `application/json`, and its size in bytes |
| `query`, `body`, `field`               | Fields as `{ name: value }`. `field` means query or body                |
| `header`                               | Any header as `{ name: value }`. The name may contain `*`               |
| `cf`                                   | `{ name: value }` for what Cloudflare knows about the connection        |
| `file`                                 | Name of an uploaded file                                                |
| `order`                                | `true` for any order, or the kind: `classic`, `block`, `direct`         |
| `paymentResult`                        | `true` for a payment result from a gateway                              |
| `suspicious`                           | `true` when attack text may be somewhere in the request                 |
| `deepNames`                            | `true` when a field has a name with more than 10 levels, like `a[b][c]` |
| `sameSite`                             | `true` when the request comes from a page of the same store             |
| `problem`                              | `too-large`, `too-many-fields` or `form-format`                         |
| `any`                                  | A list of conditions, and one of them is enough                         |
| `not`                                  | Conditions that must not be true                                        |
| `except`                               | Field names that the rule never looks at                                |
| `test`                                 | A function `(visit) => true` for any other check, only in code          |

Field names are compared the way PHP sees them. Values are compared as sent, with hidden encoding removed, also when
several kinds lie on top of each other, and without the comments and tags that can split a word, such as `union/**/select`
and `onfoc<x>us=`.
When a name must be a pattern, write pairs: `body: [[/^ref_\d+$/, '*']]`.

### Values

| Value                     | Matches                                                   |
| ------------------------- | --------------------------------------------------------- |
| `'text'`                  | The same text in any letter case. `*` stands for any text |
| `['a', 'b']`              | Any of these                                              |
| `{ above: 5, below: 10 }` | A number in this range. One side is enough                |
| `{ regex: '^VIP\\d+$' }`  | A regular expression, for the `SITES` variable            |
| `/^VIP\d+$/i`             | A regular expression, only in code                        |
| `true`, `false`           | Present or missing                                        |
| `(value, visit) => true`  | Your own check, only in code                              |

### Options

| Option           | Effect                                                          |
| ---------------- | --------------------------------------------------------------- |
| `mode`           | `'log'` records only, `'off'` switches the rule off             |
| `limitPerMinute` | Reacts only after this many matches per minute from one visitor |
| `appliesToStaff` | `true` also applies the rule to store staff                     |
| `logOnlyWhen`    | Conditions under which the rule only records                    |
| `unless`         | A last check that may ask WordPress, only in code               |
| `message`        | Text for the visitor                                            |
| `redirect`       | Address where the visitor goes instead, only in code            |
| `status`         | HTTP status of the reply. The checkout page always gets 200     |
