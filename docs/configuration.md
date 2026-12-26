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
| `staffCountries` | `["TH"]` | Countries where store staff use wp-admin                                        |
| `serverIPs`      | `[]`     | Addresses of the web server. Its own requests, such as WP-Cron, are not checked |
| `maxQuantity`    | `999`    | Largest quantity per product                                                    |
| `maxFields`      | `2000`   | Most fields in one form                                                         |
| `maxFormKB`      | `256`    | Largest amount of text from a customer                                          |
| `maxUploadMB`    | `10`     | Largest file from a customer                                                    |
| `uploadTypes`    | `null`   | Accepted file extensions, or `null` for everything that cannot run              |
| `rules`          | `{}`     | Changes to rules by name                                                        |
| `extraRules`     | `[]`     | More rules                                                                      |
| `allow`          | `[]`     | Requests that are never stopped                                                 |
| `crawlRules`     | see text | Lines for all crawlers in `robots.txt`                                          |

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

`crawlRules` keeps crawlers away from filters, sort orders and cart links, and says that texts may be used for search and
answers but not for training. The [default](../src/config/defaults.js) fits WooCommerce, Avada and YITH. An own list
replaces it, and `[]` leaves `robots.txt` as it is. It has an effect only in the mode `"block"`.

## Add a store

1. **Firewall.** Set up the rules in [Firewall and Worker](firewall.md). The Worker does not repeat their checks.

2. **Routes.** In the zone of the store, open **Workers Routes** and add these routes for the Worker. Choose
   **Fail open**, so the store keeps working when the daily quota runs out.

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

4. **Watch.** The store now runs in log mode. Read the [log](operations.md#read-the-log) for a few days.

5. **Protect.** When no real customer was caught, add the store to `SITES` with `"mode": "block"`.

## Quota

The Workers Free plan allows 100,000 requests a day for all Workers and stores together, and 10 ms of CPU time per
request. With the routes above, only pages, forms and background requests count. A page view needs about 0.1 ms.
[Firewall and Worker](firewall.md#when-the-daily-quota-is-used-up) describes what happens when the quota is used up.
