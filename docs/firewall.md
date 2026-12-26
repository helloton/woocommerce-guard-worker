# Firewall and Worker

Two layers protect a store. Each does what it can do best.

|                    | Firewall (WAF custom rules)                              | Worker                                         |
| ------------------ | -------------------------------------------------------- | ---------------------------------------------- |
| Runs               | First                                                    | After the firewall, on what is left            |
| Sees               | Address, headers, country, and whether a bot is verified | Also what is inside forms, JSON and file names |
| Limit on Free plan | 5 rules of 4,000 characters, no limit on requests        | 100,000 requests a day for all stores together |
| Knows staff        | No, a cookie can be faked                                | Yes, it asks WordPress                         |

So everything that the address or a header alone gives away belongs in the firewall. It costs no quota there, and it goes
on when the quota is used up. The Worker has no second copy of these checks.

## What the firewall must stop

Set this up in the zone of a store before the Worker:

1. **Unwanted bots**, by verified bot category. Search engines and wanted assistants are left out by name, except on the
   pages with the order of a customer: `/order-received/`, `/order-pay/` and `/view-order/`.
2. **wp-admin, wp-login.php and webmail** from countries without staff, and every list of account names: the REST API,
   `?author=`, `/wp-sitemap-users-*.xml` and `/author-sitemap.xml`.
3. **Known holes**: PHP files outside of wp-admin, backups and settings files, forms sent to static folders, and requests
   that no browser sends:

   ```text
   http.request.uri.path.extension in {"bak" "env" "sql" "zip"} or
   (http.request.method eq "POST" and starts_with(http.request.uri.path, "/wp-content/")) or
   (http.request.method in {"GET" "HEAD"} and any(http.request.headers["content-length"][*] ne "0")) or
   any(lower(http.request.headers.names[*])[*] eq "x-wcpay-platform-checkout-user") or
   (not http.cookie contains "wordpress_logged_in_" and (
     http.request.uri.path wildcard "*/wp-json/batch/*" or
     http.request.uri.path wildcard "*/wp-json/sliderrevolution/*" or
     (url_decode(http.request.uri, "r") wildcard "*page=postman*" and
      url_decode(http.request.uri, "r") wildcard "*log_id=*")))
   ```

   The last group needs a login cookie, because the editors of WordPress and Slider Revolution and the mail log of Post
   SMTP send such requests. A cookie can be faked, so the Worker checks these addresses again and asks WordPress whether
   the login is real.

   Do not stop the header `X-HTTP-Method-Override`. The editors of WordPress and WooCommerce need it, and it gives an
   attacker nothing.

4. **Attack text in the address.** `url_decode` with `"r"` removes every layer of encoding, so one pattern is enough:

   ```text
   url_decode(http.request.uri, "r") wildcard "*../*" or
   url_decode(http.request.uri, "r") wildcard "*<script*" or
   url_decode(http.request.uri, "r") wildcard "* union *select*"
   ```

5. **A check for logins, forms and visitors from abroad**, with the action Managed Challenge.

Rules 3 and 4 use functions, so they open only in the expression editor. Try a new pattern on names of ads and on real
searches first: `*union*select*` would also stop an ad named "Reunion, selected bags".

## Exceptions to the browser check

WordPress accepts a login, a contact form or an order at every address, so each exception is also a way in for forms.
Except only what programs really need, and only for reading:

```text
(http.request.uri eq "/robots.txt" and http.request.method ne "POST") or
(starts_with(http.request.uri.path, "/.well-known/") and http.request.uri.query eq "" and http.request.method ne "POST")
```

Payment gateways must send forms, so their addresses need a full exception. There the Worker takes over: the rule
`payment-result-misuse` stops every form of the store that uses them.

## Save quota

| Request                   | Better answered by                                                          |
| ------------------------- | --------------------------------------------------------------------------- |
| Static files, `wp-cron`   | A route without a Worker, see [Configuration](configuration.md#add-a-store) |
| `/favicon.ico`            | A redirect rule to the site icon. WordPress needs seconds for this redirect |
| `example.com` without www | A redirect rule, for `GET` and `HEAD` only, so no payment result is lost    |
| Filters and sort orders   | Nobody. The Worker asks crawlers in `robots.txt` not to open them           |

The last one matters most. The filters of one category can make thousands of addresses with the same products. The lines
are in the setting `crawlRules`, and most crawlers follow them within a day or two.

## When the daily quota is used up

The quota starts again at 00:00 UTC. Until then, routes with **Fail open** send requests past the Worker:

| Goes on                                               | Pauses                                                   |
| ----------------------------------------------------- | -------------------------------------------------------- |
| All firewall rules, rate limit and browser check      | Checks of what is inside forms, JSON and uploads         |
| Attack text in the address, cookies and other headers | Order rules, such as quantity, session and security code |
| Uploaded files with PHP cannot run (rule 3)           | Limits per minute for orders, logins and other forms     |

A shop keeps selling, and an attacker still has to pass the browser check first. For an estimate, open **Analytics** of
the zone, choose 30 days, and count the requests that are not static and have the cache status **Dynamic**.
