# Rules

The built-in rules are in [`src/config/rules.js`](../src/config/rules.js). They run from top to bottom, and the first
one that matches decides. A rule that only records does not hide a later rule that stops. What the address or a header
alone gives away is stopped earlier, by the [firewall](firewall.md).

## Built-in rules

| Rule                    | Stops                                                                             | Staff |
| ----------------------- | --------------------------------------------------------------------------------- | ----- |
| `too-large`             | Forms and files above the limits                                                  | no    |
| `too-many-fields`       | Forms with more fields than `maxFields`                                           | no    |
| `form-format`           | Forms sent in a way that browsers never use, which can hide data                  | no    |
| `plugin-exploit`        | Known holes in popular plugins                                                    | no    |
| `rest-route`            | REST API calls hidden in a form, and many calls in one                            | no    |
| `user-scan`             | Attempts to collect the names of accounts                                         | no    |
| `staff-role`            | Forms that ask for a staff role                                                   | no    |
| `payment-result-misuse` | Logins, carts and orders sent through the address of payment results              | no    |
| `script-injection`      | JavaScript and HTML that runs code                                                | no    |
| `sql-injection`         | SQL commands                                                                      | no    |
| `path-traversal`        | Paths to files that are not part of the site                                      | no    |
| `internal-address`      | The address where a cloud server shows its own keys                               | no    |
| `php-code`              | PHP code, dangerous PHP functions and commands for the server                     | no    |
| `object-injection`      | Serialized PHP objects                                                            | no    |
| `header-attack`         | Attack text in cookies and other headers                                          | yes   |
| `upload-type`           | Files that can run, or that are not in `uploadTypes`                              | no    |
| `order-quantity`        | Quantities that are negative, malformed or above `maxQuantity`                    | yes   |
| `order-origin`          | Orders that do not come from a page of the store                                  | yes   |
| `order-session`         | Orders without a shopping session                                                 | no    |
| `order-nonce`           | Orders without the security code of the checkout page                             | yes   |
| `order-field`           | Links, HTML or line breaks in names, addresses and phone numbers                  | yes   |
| `order-rate`            | More than 8 orders per minute from one visitor                                    | yes   |
| `account-rate`          | More than 10 logins, sign-ups or lost passwords per minute from one visitor       | no    |
| `form-rate`             | More than 20 forms, uploads, coupons or order lookups per minute from one visitor | no    |

"Staff" says whether the rule also applies to store staff.

The rules from `script-injection` to `object-injection` look at the values and names of fields, the names of files, and
the path. `header-attack` looks for the same text in headers. In payment results from a gateway, `script-injection` only
records, because a gateway may send back the name of a product with HTML, and a real payment must never be lost.

`plugin-exploit` lets visitors use only the background requests that the pages of Avada need. All others belong to its
editor, and some of them check no permission. When a new version of Avada adds one for visitors, the log shows its name
as `action`, and it must be added to `AVADA_EDITOR` in `rules.js`.

WordPress accepts most forms at every address, so no rule trusts the usual address of a form. A login that is sent to the
cart page counts like one on the account page.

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
| `sameSite`                             | `true` when the request comes from a page of the same store             |
| `problem`                              | `too-large`, `too-many-fields` or `form-format`                         |
| `not`                                  | Conditions that must not be true                                        |
| `except`                               | Field names that the rule never looks at                                |
| `test`                                 | A function `(visit) => true` for any other check, only in code          |

Field names are compared the way PHP sees them. Values are compared as sent, with hidden encoding removed, also when
several kinds lie on top of each other, and without the comments that can split a command, such as `union/**/select`.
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
| `message`        | Text for the visitor                                            |
| `status`         | HTTP status of the reply. The checkout page always gets 200     |
