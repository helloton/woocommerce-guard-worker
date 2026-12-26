# Architecture

```mermaid
flowchart LR
  Visitor --> WAF[Cloudflare WAF]
  WAF --> Guard{WooCommerce Guard}
  Guard -->|page view| Store[(WooCommerce)]
  Guard -->|checked| Store
  Guard -->|stopped| Reply[Reply with a reference]
  Guard -.->|who is this?| Store
```

The WAF comes first. It stops bots, countries and bad addresses without using the Worker quota. The Worker checks what
the WAF cannot see on the Free plan: the content of forms.

## The path of a request

1. **Page views pass at once.** A `GET` without `?` carries no data, so there is nothing to check. The REST API and
   addresses with encoded letters are the exception, because they can hide something.
2. **Settings.** `engine/site.js` finds the entry of the store in `SITES` and prepares its rules once.
3. **Facts.** `request/visit.js` and `request/body.js` describe the request in the words that rules use.
4. **Rules.** `engine/inspect.js` runs the rules. Limits and the question to WordPress come last, because they cost most.
5. **Result.** The request goes on unchanged, or `response/deny.js` answers.

## Decisions

**Read forms exactly like PHP.** An attack works only when WordPress sees it, so this Worker must see the same. Field
names follow the rules of PHP: `rest.route`, `rest[route` and `rest_route%00x` all become `rest_route`. Forms with files
are accepted only in the layout that browsers send, because PHP reads other layouts in surprising ways.

**Fail open.** A mistake in the settings, an error in the code or an empty quota lets requests pass. A shop that cannot
sell is worse than a missing extra layer. Every such error is in the log.

**Ask WordPress who is staff.** Staff may save HTML that would be an attack from anyone else. The name of a login cookie
can be faked, so the Worker asks WordPress, and only when a rule matches or a request is large. A yes is remembered for
10 minutes under a fingerprint of the login, never the login itself.

**Never lose a payment.** In results from a payment gateway, attack text is only recorded.

**Tell the visitor little, the owner everything.** The reply says what to do and shows a reference. The name of the rule
is only in the log. The log names the field but never its content, so it holds no personal data.

**Stay small.** There are no runtime dependencies. File contents are skipped, not read: the search for the end of a file
jumps ahead many bytes at a time. The same bytes are then sent on, without a copy.
