# Configuration

All settings live in one variable of the Worker, named `SITES`. No code change is needed to add a store.

In the Cloudflare dashboard, open the Worker, then **Settings > Variables and secrets > Add variable**. Enter the key
`SITES` and the settings as the value. The type can be **Text** or **JSON**. Deployments keep the value, because
`keep_vars` is on in `wrangler.jsonc`.

```json
{
  "*": { "serverIPs": ["192.0.2.10", "2001:db8::10"] },
  "example.com": { "mode": "block", "uploadTypes": ["jpg", "jpeg", "png", "pdf"] },
  "example.net": { "mode": "log" }
}
```

- The entry `*` applies to every store. An entry for a store changes it where needed.
- A name also covers its subdomains: `example.com` includes `www.example.com`.
- The closest name wins: `shop.example.com`, then `example.com`, then a name with `*` such as `*.example.org`.
- A store without an entry is only watched: the log shows what would be stopped.
- A name that does not exist, such as `maxUploadMb`, has no effect. The log reports it as `settings`.

## Settings

| Setting          | Default  | Meaning                                                                         |
| ---------------- | -------- | ------------------------------------------------------------------------------- |
| `mode`           | `"log"`  | `"block"`, `"log"` (record only) or `"off"`                                     |
| `shop`           | `true`   | `false` for a [site without WooCommerce](#a-site-without-woocommerce)           |
| `staffCountries` | `["TH"]` | Countries where store staff use wp-admin                                        |
| `serverIPs`      | `[]`     | Addresses of the web server. Its own requests, such as WP-Cron, are not checked |
| `maxQuantity`    | `999`    | Largest quantity per product                                                    |
| `maxFields`      | `2000`   | Most fields in one form                                                         |
| `maxFormKB`      | `256`    | Largest amount of text from a customer                                          |
| `maxUploadMB`    | `10`     | Largest file from a customer                                                    |
| `uploadTypes`    | `null`   | Accepted file extensions, or `null` for everything that cannot run              |
| `visitorActions` | `[]`     | More background requests that visitors use                                      |
| `visitorApis`    | `[]`     | More parts of the REST API that visitors use                                    |
| `visitorForms`   | `null`   | The forms on the pages of the site, or `null` for any form                      |
| `rules`          | `{}`     | Changes to rules by name                                                        |
| `extraRules`     | `[]`     | More rules                                                                      |
| `allow`          | `[]`     | Requests that are never stopped                                                 |
| `crawlRules`     | `[]`     | More lines for `robots.txt`, or `null` to leave the file as it is               |

`rules`, `extraRules` and `allow` use the rule language, see [Rules](rules.md). An example:

```json
{
  "example.com": {
    "mode": "block",
    "rules": { "order-rate": { "limitPerMinute": 20 }, "upload-type": { "mode": "log" } },
    "extraRules": [{ "name": "no-orders-from", "match": { "order": true, "country": ["XX", "YY"] } }],
    "allow": [{ "path": "/partner-hook/*", "header": { "x-partner-key": "secret-value" } }]
  }
}
```

## Lines for crawlers

The Worker adds [lines](../src/config/crawlers.js) to the `robots.txt` of every site in the mode `"block"`:

- Crawlers stay out of addresses that show nothing new: feeds of single pages, the REST API, and for a shop also filters,
  sort orders and the cart.
- Texts may be used for search and for answers, but not to train AI.

`crawlRules` adds more lines for one site. Three examples:

| Line                                                | Use                                                                   |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| `"Sitemap: https://www.example.com/wp-sitemap.xml"` | `robots.txt` does not name the sitemap                                |
| `"Disallow: /*?s="`, `"Disallow: /*&s="`            | Links to searches come from spam, and nobody has to find a search     |
| `"Disallow: /wp-admin/admin-ajax.php*"`             | A page sends statistics in the background, but loads no content there |

WordPress allows `/wp-admin/admin-ajax.php`. The longer line with `*` counts more. First make sure that every page still
shows its content when these requests are missing.

## Open more for visitors

Every plugin opens doors for its own pages: background requests with an `action`, and parts of the REST API. Most of
them are only for staff, but many plugins forget to check who asks. This is where most new holes are found, and a store
that cannot update its plugins stays open. So visitors may use only what the pages of a store need, and everything else
is for staff.

The list is in [`visitors.js`](../src/config/visitors.js). It knows Avada, 2C2P, Seed Confirm, Slider Revolution,
PixelYourSite, Smash Balloon, YITH One-Click Checkout and the forms of common plugins. When a store needs more, add the
names in its settings:

```json
{
  "example.com": {
    "mode": "block",
    "visitorActions": ["my_plugin_search", "my_form_*"],
    "visitorApis": ["wc/store/*"]
  }
}
```

1. **Watch.** In the mode `"log"`, or with
   `"rules": { "unused-action": { "mode": "log" }, "unused-api": { "mode": "log" } }`, the
   [log](operations.md#read-the-log) shows each request that is not in the list, with its `action` or `path`.
2. **Try each kind of page as a visitor**: home, shop, product, cart, checkout, account and every page with a form. A
   search for `action` in the scripts of the plugins finds the rare ones.
3. **Add the names that a page needs.** Do the same again after a plugin is added.

| A store with                           | Needs in `visitorApis` |
| -------------------------------------- | ---------------------- |
| Cart or checkout blocks of WooCommerce | `wc/store/*`           |
| A stock system or app with an API key  | `wc/v3/*`              |

WooCommerce always asks for the key in `wc/v3/`. The same parts also need an exception in the
[firewall](firewall.md#what-the-firewall-must-stop). Do not add `wp/v2/*`, because it lists the names of accounts.

## A site without WooCommerce

The same Worker protects a blog or the site of a company. Three settings make it fit:

```json
{
  "example.org": {
    "mode": "block",
    "shop": false,
    "visitorForms": ["_wpcf7"],
    "uploadTypes": []
  }
}
```

- **`shop: false`** changes how the Worker recognises staff. WooCommerce keeps customers out of wp-admin. Without it,
  every member can open the own profile there, so only people who may write posts count as staff. The lines about filters
  and carts in `robots.txt` are left out too.
- **`visitorForms`** names the forms on the pages, each by a field that it always has: `_wpcf7` for Contact Form 7,
  `wpforms` for WPForms. A name may contain `*`. All other forms from visitors never reach WordPress, for example a command
  for a plugin, a comment or a trackback. The visitor sees the page again. Logins, background requests and the REST API
  have rules of their own and need no name here.
- **`uploadTypes: []`** accepts no file, when no form asks for one.

After a new form is added to the site, add one of its fields too. Until then the form does nothing, and the
[log](operations.md#read-the-log) shows the rule `unused-form` with the name of its first field.

A shop can use `visitorForms` as well, but it has many forms: cart, checkout, account, coupons, reviews and more.

## Add a store

1. **Firewall.** Set up the rules in [Firewall and Worker](firewall.md). The Worker does not repeat their checks.

2. **Routes.** In the zone of the store, open **Workers Routes** and add these routes for the Worker. Choose **Fail
   open**, so the store keeps working when the daily quota runs out.

   ```text
   www.example.com/*
   example.com/*
   ```

3. **Save quota.** Add these routes with Worker **None**. They cover static files and WP-Cron, which need no check.

   ```text
   www.example.com/wp-content/*
   www.example.com/wp-includes/*
   www.example.com/wp-cron.php*
   ```

   Redirect rules for the favicon and the name without www [save more](firewall.md#save-quota).

4. **Watch.** The store now runs in log mode. Read the [log](operations.md#read-the-log) for a few days, and
   [open what is missing](#open-more-for-visitors).

5. **Protect.** When no real customer was caught, add the store to `SITES` with `"mode": "block"`.

## Quota

The Workers Free plan allows 100,000 requests a day for all Workers and stores together, and 10 ms of CPU time per
request. With the routes above, only pages, forms and background requests count. A page view needs far less than 1 ms.
[Firewall and Worker](firewall.md#when-the-daily-quota-is-used-up) describes what happens when the quota is used up.
