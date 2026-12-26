# Architecture

```mermaid
flowchart LR
  Visitor --> WAF[Cloudflare WAF]
  WAF --> Guard{WooCommerce Guard}
  Guard -->|checked| Store[(WooCommerce)]
  Guard -->|stopped| Reply[Reply with a reference]
  Guard -.->|who is this?| Store
```

The firewall comes first. It stops bots, countries and bad addresses without using the Worker quota. The Worker checks
what the firewall cannot see on the Free plan: the content of forms. [Firewall and Worker](firewall.md) lists who does
what.

## The path of a request

1. **Settings.** `engine/site.js` finds the entry of the store in `SITES` and prepares its rules once.
2. **Facts.** `request/visit.js` and `request/body.js` describe the request in the words that rules use.
3. **Rules.** `engine/inspect.js` runs the rules. Limits and the question to WordPress come last, because they cost most.
4. **Result.** The request goes on unchanged, or `response/deny.js` answers.

## Decisions

**Read forms exactly like PHP.** An attack works only when WordPress sees it, so this Worker must see the same. Field
names follow the rules of PHP: `rest.route`, `rest[route` and `rest_route%00x` all become `rest_route`. Forms with files
are accepted only in the layout that browsers send, because PHP reads other layouts in surprising ways.

**Check every request the same way.** A page view looks harmless, but plugins also read cookies and headers. The check
costs about 0.1 ms of CPU, and a shortcut for page views would be a way around it.

**Fail open.** A mistake in the settings, an error in the code or an empty quota lets requests pass. A shop that cannot
sell is worse than a missing extra layer. Every such error is in the log.

**Ask WordPress who is staff.** Staff may save HTML that would be an attack from anyone else. The name of a login cookie
can be faked, so the Worker asks WordPress, and only when a rule matches or a request is large. A yes is remembered for
10 minutes under a fingerprint of the login, never the login itself.

Staff who follow a link from a mail or another site are treated like everyone else, because the link may carry an attack
that uses their login.

**Never lose a payment.** In results from a payment gateway, HTML is only recorded.

**Tell the visitor little, the owner everything.** The reply says what to do and shows a reference. The name of the rule
is only in the log. The log names the field but never its content, so it holds no personal data.

**Answer where the visitor looks.** The checkout shows the reply above its form. The cart saves a new quantity in the
background and hides every error, so the Worker sends the page of the cart again, unchanged, with the reply on top.

**Keep crawlers out of the filters.** Crawlers open every combination of filters and sort orders, and each one is a slow
page with products that they already know. The Worker adds lines to `robots.txt` that ask them not to.

**Start warm.** The first search with a pattern costs far more CPU than the next ones, and a request on the Free plan may
use only 10 ms. So `engine/warm-up.js` checks a sample visit when the Worker starts, where 1 second is allowed.

**Stay small.** There are no runtime dependencies. File contents are skipped, not read: the search for the end of a file
jumps ahead many bytes at a time. The same bytes are then sent on, without a copy.
