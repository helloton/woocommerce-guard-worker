# Firewall and Worker

Two layers protect a store. Each does what it can do best.

|                    | Firewall (WAF custom rules)                              | Worker                                         |
| ------------------ | -------------------------------------------------------- | ---------------------------------------------- |
| Runs               | First                                                    | After the firewall, on what is left            |
| Sees               | Address, headers, country, and whether a bot is verified | Also what is inside forms, JSON and file names |
| Limit on Free plan | 5 rules of 4,000 characters, no limit on requests        | 100,000 requests a day for all stores together |
| Knows staff        | No, a cookie can be faked                                | Yes, it asks WordPress                         |

So everything that the address or a header alone gives away belongs in the firewall. It costs no quota there, and it
goes on when the quota is used up. The Worker has no rules of its own for these. Only its search for attack text covers
the whole request, because it is more exact and knows more ways to hide text.

## What Cloudflare stops by itself

The **Cloudflare Managed Free Ruleset** is always on, also on the Free plan. It stops the holes that every website is
attacked with, for example Log4j, Shellshock, many calls in one through the REST API of WordPress (CVE-2026-63030), and
old holes in Slider Revolution, Gravity Forms and Easy WP SMTP. Neither the rules below nor the Worker repeat them. The
dashboard lists them with the managed rules of a zone.

## What the firewall must stop

Set this up in the zone of a store before the Worker:

1. **Unwanted bots.** Only the wanted ones are named. Every other bot that Cloudflare knows stays out, also a new one:

   ```text
   cf.client.bot and http.request.uri.path ne "/robots.txt" and
   not cf.verified_bot_category in {"Page Preview" "Security" "Webhooks"} and
   not http.user_agent contains "Google" and not http.user_agent contains "bingbot"
   ```

   Two more conditions are needed. Collectors of training data, in the category `AI Crawler`, often carry the name of a
   wanted company. And no bot has to see the order of a customer: `/order-received/`, `/order-pay/` and `/view-order/`.

   A wanted bot that Cloudflare does not know, such as the one that makes the previews of links in TikTok, also needs an
   exception where visitors from other countries are challenged. Tie it to the network of its company, because everyone
   can use its name.

2. **What is only for staff**: wp-admin, wp-login.php and webmail from countries without staff, every list of account
   names (`?author=`, `/wp-sitemap-users-*.xml` and `/author-sitemap.xml`), files that show the version of a plugin, and

   ```text
   (http.request.uri.path contains "/wp-json" and
    not http.request.uri.path contains "/wp-json/contact-form-7/" and
    not http.cookie contains "wordpress_logged_in_") or
   (http.request.uri.path wildcard "*/readme.txt") or
   (http.request.uri.path contains "/trackback") or
   (http.request.uri.path contains "/uploads/cfdb7_uploads/" and
    not http.cookie contains "wordpress_logged_in_")
   ```

   The first part closes the REST API for visitors, except for the contact form. A cookie can be faked, so the Worker
   checks these addresses again and asks WordPress whether the login is real. When a store opens more in the
   [settings of the Worker](configuration.md#open-more-for-visitors), it needs one more exception here.

   The last part is for files that customers have sent with a form. The web server often sends pictures and documents
   itself, and then the `.htaccess` file of a plugin protects nothing.

3. **Known holes**: other ports, PHP files outside of wp-admin, backups and settings files, forms and commands for
   static folders, and requests that no browser sends:

   ```text
   not cf.edge.server_port in {80 443} or
   http.request.uri.path.extension in {"bak" "csv" "env" "log" "sql" "zip"} or
   http.request.uri.path contains "/error_log" or
   ((starts_with(http.request.uri.path, "/wp-content/") or starts_with(http.request.uri.path, "/wp-includes/")) and
    (http.request.method eq "POST" or
     ((http.request.uri.query wildcard "*&*=*" or
       (http.request.uri.query contains "=" and not http.request.uri.query wildcard "ver=*")) and
      not all(http.request.uri.args.names[*] in {"_" "compress" "fbclid" "gclid" "utm_campaign" "utm_medium" "utm_source" "v" "ver"})))) or
   (http.request.method in {"GET" "HEAD"} and any(http.request.headers["content-length"][*] ne "0")) or
   (url_decode(http.request.uri, "r") wildcard "*page=postman*" and
    url_decode(http.request.uri, "r") wildcard "*log_id=*" and
    not (starts_with(http.request.uri.path, "/wp-admin/") and http.cookie contains "wordpress_logged_in_")) or
   (http.user_agent contains "W3 Total Cache" and not ip.src in $server_ips) or
   (starts_with(http.request.uri.path, "/wp-admin/load-") and len(http.request.uri.query) gt 500 and
    not http.cookie contains "wordpress_logged_in_") or
   (url_decode(http.request.uri, "r") wildcard "*wc-api=*2c2p*" and
    not http.request.uri wildcard "/checkout*/order-received/*key=wc_order_*")
   ```

   The first line closes the other ports that Cloudflare forwards, such as 8443. The control panel of a web server often
   listens there, and it would answer under the name of the store.

   Requests for static folders do not reach the Worker, so nothing else checks them. WordPress answers for every file that is
   missing there, so a command for a plugin would work as on any page. What a page asks for has at most a version, such as
   `?ver=5.4` or `?x12`. A form, a second value and a first value that is no version are stopped, unless all names are on the
   list. It holds the marks that apps add to the link of a picture or a PDF, for example `?fbclid=` and `?utm_source=`.

   URL rewrites run before the firewall, so a rule sees the address that they have made. When a transform rule marks pictures
   for [smaller copies](https://developers.cloudflare.com/images/transform-images/), its mark belongs on the list too, here
   `compress`. Without it, the rule stops every large picture of the store.

   W3 Total Cache shows its secret code to a program with its own name, and only the server itself uses this name.
   The files `load-scripts.php` and `load-styles.php` put many files into one answer for everyone who asks. The login page
   needs only a few of them.

   The last part is for the plugin of 2C2P, which cancels an order when anybody sends it a wrong result. A real result
   comes to the address of its order. The Worker asks WooCommerce whether the key in this address is right.

   Look for `.php` in the pages of a store before you close these files. Some old themes make their small pictures with a
   script such as `timthumb.php`. Such a script needs an exception, which lets it read only the pictures of the store:

   ```text
   http.request.uri.path eq "/wp-content/themes/example/timthumb.php" and
   starts_with(http.request.uri.query, "src=https://www.example.com/wp-content/uploads/") and
   not http.request.uri.query contains "&src" and
   all(http.request.uri.args.names[*] in {"src" "w" "h" "zc"})
   ```

   Do not stop the header `X-HTTP-Method-Override`. The editors of WordPress and WooCommerce need it, and it gives an
   attacker nothing.

4. **Attack text in the address.** `url_decode` with `"r"` removes every layer of encoding, so one pattern is enough:

   ```text
   url_decode(http.request.uri, "r") wildcard "*../*" or
   url_decode(http.request.uri, "r") wildcard r"*..\\*" or
   url_decode(http.request.uri, "r") wildcard "* union *select*" or
   any(url_decode(http.request.uri.args.values[*], "r")[*] wildcard "*<*=*") or
   any(url_decode(http.request.uri.args.names[*], "r")[*] contains "<")
   ```

5. **A check for logins and visitors from abroad**, with the action Managed Challenge.

   Leave out the forms that a page sends in the background, such as `/wp-json/contact-form-7/`. Nobody can solve a
   challenge there, and a solved one counts only for the time in the setting **Challenge passage**. A visitor who came an
   hour ago could still read every page, but not send the form. The interstitial of Precursor already stops everyone
   without a clearance, also for these forms.

Rules 3 and 4 use functions and the port, so they open only in the expression editor. Write one condition per line there.
The editor keeps the lines, and a line break counts like a space. Try a new pattern on names of ads and on real searches
first: `*union*select*` would also stop an ad named "Reunion, selected bags".

The one **rate limit** of the Free plan can look at the path, but not at the query. Use it for the pages with logins,
orders and forms. The Worker counts what only the query or a form shows, such as payment results at `?wc-api=`.

## A site without WooCommerce

Its visitors have no account, and usually no page sends a background request. So the firewall can close more:

```text
(http.request.uri.path in {"/wp-admin/admin-ajax.php" "/wp-admin/admin-post.php"} and
 not http.cookie contains "wordpress_logged_in_") or
((starts_with(http.request.uri.path, "/wp-admin") or http.request.uri.path eq "/wp-login.php") and
 not ip.src.country in {"XX" "YY"})
```

- Look for `admin-ajax.php` in the pages and scripts of the site first. Some themes load more posts with it.
- The rate limit has room for the contact form, because there is no checkout.
- Leave pictures and documents open for visitors from abroad when other sites link to them, for example to the reports of a
  listed company.
- Do not write the list of allowed forms here. After a challenge, a page can arrive with the method `POST`, and only the
  Worker can lead such a visitor back to the page. This is the setting
  [`visitorForms`](configuration.md#a-site-without-woocommerce).

## Search for assistants

With **Search for Agents**, Cloudflare keeps an index of the pages and answers questions of AI assistants at
`/.well-known/search`. An assistant then needs one request instead of many page views. Each question counts for the quota of
AI Search, so only assistants that Cloudflare knows may ask, and rule 1 has already stopped the unwanted ones:

```text
starts_with(http.request.uri.path, "/.well-known/search") and not cf.client.bot
```

These settings make it work:

- The crawler that fills the index calls itself `Cloudflare-AI-Search-External`, and Cloudflare counts it as an
  `AI Crawler`. So it needs an exception in both conditions of rule 1 and in the browser check. It only reads sites of its
  own account.
- Choose **Discover** for the way it finds pages. With **Sitemap** it comes as a program that Cloudflare does not know.
- A question can also come with the method `QUERY`. Leave it open for this address when rule 3 closes unusual methods.
- The rate limit covers `/.well-known/`, so one address cannot use up the quota.
- Set the keyword match mode to **OR**. With **AND**, a question finds nothing unless every word is on the page. Choose
  **Character Trigram** for languages that write without spaces, such as Thai and Chinese.
- Let content selectors keep only the main part of a page, for a product `.entry-summary`. Menus, galleries and related
  products push the answer out of the results and also count for the quota.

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

The last one matters most. The filters of one category can make thousands of addresses with the same products. Most
crawlers follow the [lines of the Worker](configuration.md#lines-for-crawlers) within a day or two.

## When the daily quota is used up

The quota starts again at 00:00 UTC. Until then, routes with **Fail open** send requests past the Worker:

| Goes on                                               | Pauses                                                   |
| ----------------------------------------------------- | -------------------------------------------------------- |
| All firewall rules, rate limit and browser check      | Checks of what is inside forms, JSON and uploads         |
| Attack text in the address, cookies and other headers | Order rules, such as quantity, session and security code |
| REST API closed for visitors without a login          | Background requests and forms that no visitor uses       |
| Uploaded files with PHP cannot run (rule 3)           | Limits per minute for orders, logins and other forms     |

A shop keeps selling, and an attacker still has to pass the browser check first. For an estimate, open **Analytics** of
the zone, choose 30 days, and count the requests that are not static and have the cache status **Dynamic**.
